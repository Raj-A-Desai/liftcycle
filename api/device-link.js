import { createClient } from '@supabase/supabase-js'

// Only an already verified owner can invite a second browser.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'POST') return res.status(405).end()
  const bearer = /^Bearer (\S+)$/.exec(req.headers.authorization || '')?.[1]
  if (!bearer) return res.status(401).end()
  try {
    const admin = createClient('https://xzeshoksqfmxehrwijqo.supabase.co', process.env.SUPABASE_SERVICE_ROLE_KEY, {auth:{persistSession:false,autoRefreshToken:false}})
    const {data:{user}, error} = await admin.auth.getUser(bearer)
    if (error || !user?.email_confirmed_at) return res.status(403).end()
    const owner = await admin.from('homebase_owner').select('user_id').eq('user_id',user.id).maybeSingle().throwOnError()
    if (!owner.data) return res.status(403).end()
    const issued = await admin.auth.admin.generateLink({type:'magiclink',email:user.email})
    if (issued.error) throw issued.error
    return res.json({ticket:issued.data.properties.hashed_token})
  } catch { return res.status(503).end() }
}
