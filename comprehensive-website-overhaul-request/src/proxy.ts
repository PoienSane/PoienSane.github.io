import { NextRequest, NextResponse } from 'next/server';

const entries = new Set(['/pan', '/lexis', '/ocr', '/chess', '/markdown', '/physic', '/physic/stats', '/physic/paper', '/physic/wrong']);

export function proxy(request: NextRequest) {
  const url = request.nextUrl;
  if (!entries.has(url.pathname)) return NextResponse.next();

  // A path-relative redirect preserves query parameters without reflecting an untrusted Host header.
  return new NextResponse(null, {
    status: 308,
    headers: { Location: `${url.pathname}/${url.search}` },
  });
}

export const config = {
  matcher: ['/pan', '/lexis', '/ocr', '/chess', '/markdown', '/physic', '/physic/stats', '/physic/paper', '/physic/wrong'],
};
