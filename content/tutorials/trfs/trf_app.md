---
title: TRF explorer
summary: Simulate a neural response to events, surprisal-like pulses or a smooth envelope, then estimate the TRF back, with or without ridge regularisation.
date: '2026-11-26'
order: 2
wide: true
modules: [trf.js]
---
A response is simulated as *stimulus ⋆ kernel + noise* (100 Hz, 30 s), and the kernel is estimated back by least squares on the lagged design matrix *X*, optionally with ridge: β = (XᵀX + λI)⁻¹ Xᵀy.
Everything runs in your browser. It is a port of the explorer from my [CNSP 2025 tutorial](https://github.com/Hugo-W/CNSP25_tutorial_HWeissbart).

<noscript><p>This explorer needs JavaScript.</p></noscript>
<div id="trf-explorer" hidden>
<section class="frame trf-controls"><span class="tag">controls</span>
<div class="ctls">
<label class="ctl"><span>stimulus</span><select id="stim"></select><output></output></label>
<label class="ctl"><span>true kernel</span><select id="kernel"></select><output></output></label>
<label class="ctl" data-for="interval"><span>event interval (s)</span><input type="range" id="interval" min="0.05" max="1.5" step="0.01"><output for="interval"></output></label>
<label class="ctl" data-for="cutoff"><span>low-pass (Hz)</span><input type="range" id="cutoff" min="0.5" max="25" step="0.5"><output for="cutoff"></output></label>
<label class="ctl"><span>SNR (log10)</span><input type="range" id="snr" min="-1.5" max="3" step="0.25"><output for="snr"></output></label>
<label class="ctl"><span>ridge</span><span><input type="checkbox" id="ridge"> regularise</span><output></output></label>
<label class="ctl"><span>λ (log10)</span><input type="range" id="loglam" min="-6" max="5" step="0.25"><output for="loglam"></output></label>
<div class="ctl"><span></span><span><button class="btn" type="button" id="resample">new noise</button> <button class="btn" type="button" id="reset">reset</button></span></div>
</div>
<pre class="readout" aria-live="polite"></pre>
</section>
<section class="frame bleed"><span class="tag">signals · first 10 s</span><canvas class="plot wide" aria-label="stimulus and response"></canvas></section>
<div class="grid trf3">
<section class="frame bleed"><span class="tag">kernel</span><canvas class="plot" aria-label="estimated TRF"></canvas></section>
<section class="frame bleed"><span class="tag">XᵀX</span><canvas class="plot" aria-label="XᵀX matrix"></canvas></section>
<section class="frame bleed"><span class="tag">eigenvalues of XᵀX</span><canvas class="plot" aria-label="eigenvalue spectrum"></canvas></section>
</div>
</div>

## Things to try

- **TRF = ERP.** Event onsets, ridge off, interval above ~0.85 s. Epochs never overlap, so XᵀX is diagonal (count of events × identity) and the TRF is exactly the event average. The readout shows the difference at machine precision.
- **Overlap.** Bring the interval down to 0.3 s. Neighbouring responses now overlap. The ERP gets smeared by them, while the TRF still recovers the kernel. This is the deconvolution that regression does for free.
- **Surprisal-like pulses.** Valued pulses: the TRF is now the value-weighted average (Σ vᵢ·epochᵢ / Σ vᵢ²), and the same equivalence holds without overlap.
- **Smooth input.** Switch to the smooth signal and lower the low-pass cutoff. Neighbouring lags become nearly collinear, the eigenvalues of XᵀX collapse, and the condition number explodes. Without ridge, noise in those weak directions is amplified and the TRF falls apart.
- **What ridge does.** Turn ridge on. λ (the dashed line on the eigenvalue plot) shrinks every direction whose eigenvalue sits below it, so it acts as a low-pass on the TRF. On impulse inputs it only scales the TRF down by N / (N + λ). Ridge is a cure for ill-conditioned (smooth) inputs, not something events need.
- **Noise.** Lower the SNR to see how much regularisation the smooth case needs before the kernel's shape comes back.
