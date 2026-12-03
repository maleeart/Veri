import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ ok: false, reason: 'no_api_key' });
    }

    const { imageBase64, mimeType = 'image/jpeg', prevValues = {}, mode = 'mea', meterName = '' } = await request.json();
    if (!imageBase64) {
      return NextResponse.json({ ok: false, error: 'ไม่มีข้อมูลรูปภาพ' }, { status: 400 });
    }

    const prompt = mode === 'single'
      ? [
          `You are reading an electric sub-meter display photo${meterName ? ` for "${meterName}"` : ''}.`,
          '1. Read the MAIN cumulative energy / meter reading number shown on the LCD or mechanical counter display (integer or decimal).',
          '2. Detect the energy unit shown alongside the reading on the display: "kWh" or "MWh" (return null if neither kWh nor MWh is clearly shown).',
          '3. Ignore serial numbers, model numbers, CT ratios, or printed labels on the meter casing.',
          'Return strict JSON only: {"code":null,"value":"12345.6","unit":"kWh"} (use null for unknown fields).',
        ].join('\n')
      : [
          'You are reading an ELSTER / MEA digital electric meter LCD display photo.',
          '1. Look at the TOP-LEFT corner INSIDE the LCD screen for the 3-digit (or 2-digit) register code. Valid codes are ONLY: 010, 011, 012, 020, 021, 022, 031, 032, 060, 061 (or 10, 11, 12, 20, 21, 22, 31, 32, 60, 61).',
          '2. Look at the CENTER / MAIN LARGE 7-segment digits INSIDE the LCD screen for the meter reading value (a decimal or integer number). Ignore any serial numbers or labels printed on the plastic meter casing outside the LCD.',
          `3. Optional previous day values for trend reference (do not copy blindly, only use to verify decimal point placement): ${JSON.stringify(prevValues)}.`,
          'Return strict JSON only: {"code":"010","value":"1234.56"} (use null if not visible).',
        ].join('\n');

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inline_data: { mime_type: mimeType, data: imageBase64 } },
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
            responseMimeType: 'application/json',
          },
        }),
      }
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return NextResponse.json({ ok: false, reason: 'api_error', error: errText || `HTTP ${res.status}` });
    }

    const json = await res.json();
    const parts = json?.candidates?.[0]?.content?.parts || [];
    const rawText = (parts.find(p => p.text && !p.thought) || parts[0])?.text || '';
    let parsed = null;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      const m = rawText.match(/\{[\s\S]*\}/);
      if (m) parsed = JSON.parse(m[0]);
    }

    const rawUnit = parsed?.unit ? String(parsed.unit).trim().toLowerCase() : '';
    const unit = rawUnit === 'mwh' ? 'MWh' : rawUnit === 'kwh' ? 'kWh' : null;

    return NextResponse.json({
      ok: true,
      code: parsed?.code ? String(parsed.code).trim() : null,
      value: parsed?.value !== null && parsed?.value !== undefined ? String(parsed.value).trim() : null,
      unit,
    });
  } catch (err) {
    return NextResponse.json({ ok: false, reason: 'exception', error: String(err?.message || err) });
  }
}
