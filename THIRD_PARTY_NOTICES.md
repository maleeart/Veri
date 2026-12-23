# Third-Party Open Source Software & Asset Notices

**Application:** Veri — Smart Facility Inspection & PM (กฟผ.สำนักงานไทรน้อย)  
**Last Audited:** December 2026

This document lists the third-party open-source libraries, fonts, and external services used in **Veri**, together with their respective licenses and copyright notices. All third-party packages used in this project are governed by permissive open-source licenses (MIT, ISC, Apache-2.0, BSD, SIL OFL-1.1) with **no GPL-only, AGPL, SSPL, or proprietary commercial dependencies**.

---

## 1. Direct npm Dependencies

| Package | Version | License | Copyright / Maintainer | Repository |
|---|---|---|---|---|
| `next` | 14.2.35 | **MIT** | Vercel, Inc. | https://github.com/vercel/next.js |
| `react` | 18.3.1 | **MIT** | Meta Platforms, Inc. and affiliates | https://github.com/facebook/react |
| `react-dom` | 18.3.1 | **MIT** | Meta Platforms, Inc. and affiliates | https://github.com/facebook/react |
| `next-auth` | 4.24.14 | **ISC** | Iain Collins & NextAuth.js Contributors | https://github.com/nextauthjs/next-auth |
| `exceljs` | 4.4.0 | **MIT** | Guyon Roche & ExcelJS Contributors | https://github.com/exceljs/exceljs |
| `html2canvas` | 1.4.1 | **MIT** | Niklas von Hertzen | https://github.com/niklasvh/html2canvas |
| `jspdf` | 4.2.1 | **MIT** | Parallax Agency Ltd. & jsPDF Contributors | https://github.com/parallax/jsPDF |
| `jszip` | 3.10.1 | **MIT** *(dual-licensed MIT OR GPL-3.0-or-later; used under MIT)* | Stuart Knightley & JSZip Contributors | https://github.com/Stuk/jszip |
| `tesseract.js` | 7.0.0 | **Apache-2.0** | Naptha / Tesseract.js Contributors | https://github.com/naptha/tesseract.js |
| `patch-package` *(dev)* | 8.0.1 | **MIT** | David Sheldrick | https://github.com/ds300/patch-package |

> **Transitive Dependencies:** All ~214 transitive packages in `node_modules` have been audited and use permissive licenses (`MIT`, `ISC`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `0BSD`, `CC-BY-4.0`, `Unlicense`, `Zlib`). Dual-licensed packages (`jszip`, `dompurify`) are used exclusively under their permissive options (`MIT` and `Apache-2.0`, respectively).

---

## 2. Client-Side Libraries (Embedded Building Meter Form)

| Library | Version | License | Source |
|---|---|---|---|
| SheetJS Community Edition (`xlsx`) | 0.20.3 | **Apache-2.0** | https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js |
| Tesseract.js | 5.x | **Apache-2.0** | https://github.com/naptha/tesseract.js |

---

## 3. Fonts

All fonts are loaded via Google Fonts and licensed under the **SIL Open Font License 1.1 (OFL-1.1)**, which permits free personal, educational, competition, and commercial use:

- **Sarabun** — Cadson Demak (SIL OFL 1.1)
- **Noto Sans Thai** — Google Fonts (SIL OFL 1.1)
- **IBM Plex Sans Thai** & **IBM Plex Mono** — IBM Corp. (SIL OFL 1.1)

---

## 4. External APIs & Hosting Notes

- **Google Gemini API (`generativelanguage.googleapis.com`):** Used strictly for server-side OCR of electric meter LCD digit photos via environment variable `GEMINI_API_KEY` (no API keys are hardcoded in source code; meter digit photos contain no personal data).
- **Google OAuth 2.0 (via NextAuth.js):** Used for user authentication.
- **GitHub REST API:** Used for structured JSON/CSV inspection record storage via server-side `GITHUB_TOKEN`.
- **Deployment Portability:** Built on standard Next.js (MIT) and Node.js; can be deployed either on managed hosting (e.g., Vercel Pro for organizational production use) or self-hosted on internal EGAT on-premise servers / Docker without vendor lock-in.

---

## 5. Standard License Texts (Summary)

### MIT License
Permission is hereby granted, free of charge, to any person obtaining a copy of the above MIT-licensed software and associated documentation files, to deal in the software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the software, subject to including the above copyright notice and this permission notice in all copies or substantial portions of the software. The software is provided "AS IS", without warranty of any kind.

### ISC License
Permission to use, copy, modify, and/or distribute the above ISC-licensed software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies. The software is provided "AS IS", without warranty of any kind.

### Apache License 2.0
Licensed under the Apache License, Version 2.0 (the "License"); you may not use the above Apache-2.0-licensed files except in compliance with the License. You may obtain a copy of the License at http://www.apache.org/licenses/LICENSE-2.0. Unless required by applicable law or agreed to in writing, software distributed under the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND.

### SIL Open Font License 1.1
The fonts listed in Section 3 are licensed under the SIL Open Font License, Version 1.1, available at https://openfontlicense.org/.
