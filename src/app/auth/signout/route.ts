import { NextResponse } from 'next/server';
import { isSameOrigin } from '@/lib/api';
import { authClient } from '@/lib/supabase/auth';

export async function POST(request: Request) {
  if (isSameOrigin(request)) {
    const supabase = await authClient();
    await supabase.auth.signOut();
  }
  return NextResponse.redirect(new URL('/admin', request.url), 303);
}
