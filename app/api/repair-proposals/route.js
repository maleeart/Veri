import { NextResponse } from 'next/server';
import { 
  saveRepairProposal, 
  listRepairProposals, 
  loadRepairProposalByRef, 
  deleteRepairProposal 
} from '../../../src/lib/githubStorage';
import { requireRole } from '../../../src/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const refNo = searchParams.get('refNo');

    if (refNo) {
      const proposal = await loadRepairProposalByRef(refNo);
      if (!proposal) {
        return NextResponse.json({ error: 'ไม่พบใบเสนอแจ้งซ่อม' }, { status: 404 });
      }
      return NextResponse.json(proposal);
    }

    const proposals = await listRepairProposals();
    return NextResponse.json({ ok: true, proposals });
  } catch (err) {
    console.error('repair-proposals GET error:', err);
    return NextResponse.json({ ok: false, error: String(err?.message || err), proposals: [] }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    if (!body || !body.refNo) {
      return NextResponse.json({ error: 'ต้องระบุเลขที่ใบเสนอซ่อม (refNo)' }, { status: 400 });
    }

    const result = await saveRepairProposal(body);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error('repair-proposals POST error:', err);
    return NextResponse.json({ ok: false, error: String(err?.message || err) }, { status: 500 });
  }
}

export async function PATCH(request) {
  try {
    const body = await request.json();
    const { refNo, status, poNumber, poNote, pin, approverProfile } = body || {};
    if (!refNo) {
      return NextResponse.json({ ok: false, error: 'ต้องระบุเลขที่ใบเสนอซ่อม (refNo)' }, { status: 400 });
    }

    const allowedStatuses = ['pending_approval', 'approved', 'po_issued'];
    if (!allowedStatuses.includes(status)) {
      return NextResponse.json({ ok: false, error: 'สถานะไม่ถูกต้อง' }, { status: 400 });
    }

    const auth = await requireRole('admin');
    const hasValidPin = pin && String(pin).trim() === '8888';
    if (!auth.ok && !hasValidPin) {
      return NextResponse.json({ ok: false, error: auth.error || 'เฉพาะแอดมินเท่านั้นที่สามารถเปลี่ยนสถานะนี้ได้' }, { status: auth.status || 403 });
    }

    const existing = await loadRepairProposalByRef(refNo);
    if (!existing) {
      return NextResponse.json({ ok: false, error: 'ไม่พบใบเสนอแจ้งซ่อม' }, { status: 404 });
    }

    const adminName = auth.ok ? (auth.session?.user?.name || 'Admin') : 'Admin (PIN)';
    const nowIso = new Date().toISOString();
    const updated = { ...existing, status };

    if (status === 'po_issued') {
      updated.poNumber = typeof poNumber === 'string' ? poNumber.trim() : (existing.poNumber || '');
      updated.poNote = typeof poNote === 'string' ? poNote.trim() : (existing.poNote || '');
      updated.poIssuedAt = nowIso;
      updated.poIssuedBy = adminName;

      // Preserve existing approver signature or stamp with provided approverProfile if not signed yet
      if (!existing.signatures?.approver?.signed && approverProfile) {
        updated.signatures = {
          ...(existing.signatures || {}),
          approver: {
            name: approverProfile.name || 'ผู้ตรวจสอบและรับรอง',
            role: approverProfile.role || '',
            signed: true,
            decision: 'approved',
            image: approverProfile.signatureUrl || null,
            approvedAt: nowIso
          }
        };
      }
    } else if (status === 'approved') {
      delete updated.poNumber;
      delete updated.poNote;
      delete updated.poIssuedAt;
      delete updated.poIssuedBy;
    } else if (status === 'pending_approval') {
      delete updated.poNumber;
      delete updated.poNote;
      delete updated.poIssuedAt;
      delete updated.poIssuedBy;
    }

    const result = await saveRepairProposal(updated);
    return NextResponse.json({ ok: true, proposal: updated, ...result });
  } catch (err) {
    console.error('repair-proposals PATCH error:', err);
    return NextResponse.json({ ok: false, error: String(err?.message || err) }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const { searchParams } = new URL(request.url);
    const refNo = searchParams.get('refNo');
    if (!refNo) {
      return NextResponse.json({ error: 'ต้องระบุ refNo' }, { status: 400 });
    }

    const result = await deleteRepairProposal(refNo);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error('repair-proposals DELETE error:', err);
    return NextResponse.json({ ok: false, error: String(err?.message || err) }, { status: 500 });
  }
}

