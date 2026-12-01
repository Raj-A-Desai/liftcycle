import { createClient } from 'npm:@supabase/supabase-js@2.57.4'
import push from 'npm:web-push@3.6.7'
import { plannedName } from './plan.ts'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {auth:{persistSession:false}})
const devices = () => db.from('workout_push_devices')
const config = () => db.from('workout_push_config')
const headers = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Content-Type':'application/json'}
const reply = (value:unknown, status=200) => new Response(JSON.stringify(value),{headers,status})
function validEndpoint(raw:string) {
  try {
    const url = new URL(raw)
    return url.protocol==='https:' && !url.username && !url.password && !url.port &&
      (url.hostname==='web.push.apple.com' || url.hostname.endsWith('.push.apple.com') || url.hostname==='fcm.googleapis.com' || url.hostname.endsWith('.push.services.mozilla.com'))
  } catch { return false }
}
async function configuration() {
  let row = (await config().select('*').eq('id',true).single().throwOnError()).data!
  if (!row.vapid) {
    await config().update({vapid:push.generateVAPIDKeys()}).eq('id',true).is('vapid',null).throwOnError()
    row = (await config().select('*').eq('id',true).single().throwOnError()).data!
  }
  return row
}
async function deliver(sub:any, keys:any, data:unknown) {
  if (!validEndpoint(sub.endpoint)) throw Error('Invalid endpoint')
  const request = push.generateRequestDetails(sub,JSON.stringify(data),{TTL:1200,vapidDetails:{subject:'https://xzeshoksqfmxehrwijqo.supabase.co',...keys}})
  const response = await fetch(request.endpoint,{method:'POST',headers:request.headers,body:new Uint8Array(request.body),redirect:'error'})
  if (response.status===404 || response.status===410) {
    await devices().delete().eq('endpoint',sub.endpoint).throwOnError()
    return false
  }
  if (!response.ok) throw Error('Push provider declined delivery')
  return true
}
Deno.serve(async req=>{
  if (req.method==='OPTIONS') return new Response(null,{headers})
  if (req.method!=='POST') return reply({error:'POST required'},405)
  try {
    const b=await req.json()
    if (b.action==='dispatch') {
      if (!req.headers.has('x-workout-job')) return reply({},401)
      const c=await configuration()
      if (req.headers.get('x-workout-job')!==c.cron_token) return reply({},401)
      const device=(await devices().select('*').eq('endpoint',b.endpoint).maybeSingle().throwOnError()).data
      if (!device || device.last_sent===b.date) return reply({sent:false})
      const saved=(await db.from('user_app_state').select('state').eq('user_id',device.user_id).maybeSingle().throwOnError()).data
      const name=plannedName(saved?.state,b.date)
      if (!name) return reply({sent:false})
      let claim=devices().update({last_sent:b.date}).eq('endpoint',b.endpoint).eq('user_id',device.user_id)
      claim=device.last_sent ? claim.eq('last_sent',device.last_sent) : claim.is('last_sent',null)
      if (!(await claim.select('last_sent').maybeSingle().throwOnError()).data) return reply({sent:false})
      try {
        const sent=await deliver(device.subscription,c.vapid,{title:name+' workout',body:'Tap to open your scheduled session.',date:b.date,owner:device.user_id})
        return reply({sent})
      } catch (error) {
        await devices().update({last_sent:device.last_sent}).eq('endpoint',b.endpoint).eq('last_sent',b.date).throwOnError()
        throw error
      }
    }
    const token=req.headers.get('authorization')?.replace(/^Bearer /i,'')
    if (!token) return reply({},401)
    const {data:{user}}=await db.auth.getUser(token)
    if (!user) return reply({},401)
    if (b.action==='key') return reply({key:(await configuration()).vapid.publicKey})
    if (!validEndpoint(b.endpoint)) return reply({error:'Unsupported push provider'},400)
    const owned=()=>devices().select('*').eq('endpoint',b.endpoint).eq('user_id',user.id).maybeSingle().throwOnError()
    if (b.action==='save') {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(b.time) || typeof b.zone!=='string') return reply({},400)
      try { new Intl.DateTimeFormat('en',{timeZone:b.zone}) } catch { return reply({},400) }
      const keys=b.subscription?.keys
      if (b.subscription?.endpoint!==b.endpoint || !/^[\w-]{87}$/.test(keys?.p256dh??'') || !/^[\w-]{22}$/.test(keys?.auth??'')) return reply({},400)
      const values={subscription:{endpoint:b.endpoint,keys},remind_at:b.time,timezone:b.zone}
      if ((await owned()).data) await devices().update(values).eq('endpoint',b.endpoint).eq('user_id',user.id).throwOnError()
      else await devices().insert({...values,endpoint:b.endpoint,user_id:user.id}).throwOnError()
      return reply({enabled:true})
    }
    const device=(await owned()).data
    if (b.action==='status') return reply({enabled:!!device,time:device?.remind_at?.slice(0,5)})
    if (b.action==='remove') {
      await devices().delete().eq('endpoint',b.endpoint).eq('user_id',user.id).throwOnError()
      return reply({enabled:false})
    }
    if (b.action==='test' && device) {
      const sent=await deliver(device.subscription,(await configuration()).vapid,{title:'Homebase reminders are on',body:'Tap to open Training.'})
      return reply({sent})
    }
    return reply({error:'Unknown request'},400)
  } catch { return reply({error:'Reminder request failed. Please try again.'},500) }
})
