import { NextResponse, type NextRequest } from 'next/server';
import { authClient } from '@/lib/supabase/auth';

/** The magic link lands here with ?code=…; swap it for a session. */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code');
  const to = new URL('/admin', request.url);
  if (code) {
    const supabase = await authClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) to.searchParams.set('error', 'link');
  } else {
    to.searchParams.set('error', 'link');
  }
  return NextResponse.redirect(to, 303);
}
