import { NextResponse } from 'next/server';
import { requireRole } from '../../../src/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BASE = 'https://api.github.com';
const DATA_BRANCH = 'data';

function getGitHubConfig() {
  const token = process.env.GITHUB_TOKEN;
  const owner = process.env.GITHUB_REPO_OWNER;
  const repo = process.env.GITHUB_REPO_NAME;
  if (!token || !owner || !repo) {
    throw new Error('ตั้งค่า GitHub ENV ไม่ครบ');
  }
  return { token, owner, repo };
}

function encPath(p) {
  return p.split('/').map(encodeURIComponent).join('/');
}

/**
 * GET /api/elec-photo?path=data/elec-photos/2026/xxx.jpg
 * Streams a stored electrical inspection photo from GitHub `data` branch.
 */
export async function GET(request) {
  try {
    const gate = await requireRole('visitor');
    if (!gate.ok) {
      return NextResponse.json({ error: gate.error }, { status: gate.status });
    }

    const { searchParams } = new URL(request.url);
    const filePath = (searchParams.get('path') || '').trim();
    if (
      !filePath.startsWith('data/elec-photos/') ||
      filePath.includes('..') ||
      !/^data\/elec-photos\/[0-9]{4}\/[a-zA-Z0-9._-]+$/.test(filePath)
    ) {
      return NextResponse.json({ error: 'path รูปภาพไม่ถูกต้อง' }, { status: 400 });
    }

    const { token, owner, repo } = getGitHubConfig();
    const res = await fetch(
      `${BASE}/repos/${owner}/${repo}/contents/${encPath(filePath)}?ref=${encodeURIComponent(DATA_BRANCH)}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github.raw+json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
        cache: 'no-store',
      }
    );

    if (!res.ok) {
      return NextResponse.json({ error: 'ไม่พบรูปภาพ' }, { status: res.status === 404 ? 404 : 502 });
    }

    const arrayBuffer = await res.arrayBuffer();
    const ext = filePath.split('.').pop()?.toLowerCase();
    const contentType =
      ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';

    return new Response(arrayBuffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'private, max-age=31536000, immutable',
      },
    });
  } catch (err) {
    console.error('elec-photo GET error:', err);
    return NextResponse.json({ error: String(err?.message || err) }, { status: 500 });
  }
}

/**
 * POST /api/elec-photo
 * Uploads a single compressed image (dataUrl) to GitHub `data` branch and returns a lightweight URL.
 * Keeps the main `/api/save-record` JSON payload tiny so Vercel's 4.5 MB limit is never exceeded.
 */
export async function POST(request) {
  try {
    const gate = await requireRole('user');
    if (!gate.ok) {
      return NextResponse.json({ error: gate.error }, { status: gate.status });
    }

    const body = await request.json();
    const dataUrl = typeof body?.dataUrl === 'string' ? body.dataUrl : '';
    const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\r\n]+)$/);
    if (!match) {
      return NextResponse.json({ error: 'รูปแบบรูปภาพไม่ถูกต้อง' }, { status: 400 });
    }

    const mime = match[1].toLowerCase();
    const pureBase64 = match[2].replace(/\s+/g, '');
    const approxBytes = Math.floor((pureBase64.length * 3) / 4);
    if (approxBytes > 3.5 * 1024 * 1024) {
      return NextResponse.json({ error: 'ขนาดรูปภาพใหญ่เกิน 3.5 MB' }, { status: 413 });
    }

    const rawYear = String(body?.year || new Date().getFullYear()).replace(/[^0-9]/g, '').slice(0, 4);
    const year = rawYear.length === 4 ? rawYear : String(new Date().getFullYear());
    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    const rand = Math.random().toString(36).slice(2, 8);
    const filePath = `data/elec-photos/${year}/elec_${Date.now()}_${rand}.${ext}`;

    const { token, owner, repo } = getGitHubConfig();

    let lastStatus = 500;
    let lastErrText = '';
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await fetch(
        `${BASE}/repos/${owner}/${repo}/contents/${encPath(filePath)}`,
        {
          method: 'PUT',
          cache: 'no-store',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            message: `อัปโหลดรูปตรวจบริภัณฑ์ไฟฟ้า ${filePath}`,
            content: pureBase64,
            branch: DATA_BRANCH,
          }),
        }
      );

      if (res.ok) {
        const url = `/api/elec-photo?path=${encodeURIComponent(filePath)}`;
        return NextResponse.json({ ok: true, path: filePath, url });
      }

      lastStatus = res.status;
      lastErrText = await res.text().catch(() => '');
      // Retry on transient 409/5xx GitHub branch lock conflicts
      if (res.status === 409 || res.status >= 500) {
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
        continue;
      }
      break;
    }

    return NextResponse.json(
      { error: `อัปโหลดรูปภาพไม่สำเร็จ (HTTP ${lastStatus}): ${lastErrText.slice(0, 180)}` },
      { status: lastStatus >= 400 && lastStatus < 600 ? lastStatus : 502 }
    );
  } catch (err) {
    console.error('elec-photo POST error:', err);
    return NextResponse.json({ error: String(err?.message || err) }, { status: 500 });
  }
}
