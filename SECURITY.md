# Security

Please report a security problem privately: open the **Security** tab of this repository and choose **Report a vulnerability**. Please do not open a public issue for it.

Ishara has no server, no accounts and no uploads. The parts most worth a look are:

- the camera: frames are read in the browser and never stored or sent (`web/src/core/engine.ts`, `reader.ts`)
- typed words: shown as text, never as HTML (`web/src/ui/dom.ts`)
- the security headers: `web/vercel.json`
