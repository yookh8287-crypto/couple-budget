import { createClient } from '@supabase/supabase-js'

// Supabase 무료 플랜 자동 일시정지 방지용.
// Vercel Cron(vercel.json)이 매일 호출 → DB에 가벼운 쿼리 1회.
export const dynamic = 'force-dynamic'

export async function GET() {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  )
  // RLS 때문에 결과는 비어 있어도 DB 쿼리는 실행됨
  const { error } = await supabase.from('couples').select('id').limit(1)
  return Response.json({ ok: !error, at: new Date().toISOString() }, { status: error ? 500 : 200 })
}
