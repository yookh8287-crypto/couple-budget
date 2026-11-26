import { supabase } from './supabase'

// 회원가입 (프로필은 DB 트리거가 metadata로 자동 생성 — supabase/security.sql)
export async function signUp(email, password, nickname, role) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { nickname, role } },
  })
  if (error) return { error }
  return { data }
}

// 로그인
export async function signIn(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) return { error }
  return { data }
}

// 로그아웃
export async function signOut() {
  const { error } = await supabase.auth.signOut()
  return { error }
}

// 현재 유저 가져오기
export async function getUser() {
  const { data: { user } } = await supabase.auth.getUser()
  return user
}

// 프로필 가져오기
export async function getProfile(userId) {
  const { data, error } = await supabase
    .from('profiles')
    .select('*, couples(*)')
    .eq('id', userId)
    .single()
  if (error) return null
  return data
}

// 커플 코드 생성 (DB 함수: 코드 생성 + 내 프로필 연결)
export async function createCouple() {
  const { data: couple, error } = await supabase.rpc('create_couple')
  if (error) return { error }
  return { couple }
}

// 커플 코드로 연결 (DB 함수: 코드 확인 + 최대 2명 제한)
export async function joinCouple(userId, code) {
  const { data: couple, error } = await supabase.rpc('join_couple', { p_code: code })
  if (error) return { error: { message: error.message || '유효하지 않은 코드예요.' } }
  return { couple }
}
