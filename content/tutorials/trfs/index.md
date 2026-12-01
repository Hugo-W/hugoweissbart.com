---
title: A tutorial on Temporal Response Functions
summary: What TRFs are, how to estimate and regularise them, and how to use them as forward (encoding) and backward (decoding) models, with tips and tricks to go further, and faster.
date: '2024-09-09'
math: true
toc: true
order: 1
---
In electrophysiology and neuroscience, _Temporal Response Functions_ (TRFs) are a data-driven approximation of the neural response to a stimulus.
A first analogy is the neural receptive field: one estimates the filter kernel (the neural response) that an impulse in stimulus-feature space would elicit.
Looking outside neuroscience, the method is quickly recognised as a form of generalised linear modelling, or as [Wiener filtering](https://en.wikipedia.org/wiki/Wiener_filter).

> In other words, there is absolutely **nothing** special about TRFs: they are probably the most rudimentary method one could think of to extract and interpret a neural response to a stimulus given as a time series.

### A naming issue

"ERP" is as bad a name as "TRF". If you want to call ERPs "trial averages", why not? You would then name the method, but not the signal you interpret. The same goes for TRFs.

The term "TRF" re-labels its predecessors: new to neuroscience, yet old. One could, to do justice to the method, call it "linear modelling", but that drops the temporal aspect. "Wiener filter" (which it exactly is) would blur the definition for anyone who is not a signal-processing engineer. "Time-lagged regression", maybe? That sounds like we are only trying to please statisticians. Perhaps it is simply a name per field.

There is one real difference between TRFs and all the other names out there (despite the identical maths): with TRFs, we as neuroscientists directly _interpret_ and _analyse_ the regression coefficients **as if they were neural signals**.

The estimation itself is standard: ordinary least squares, regularised (ridge) regression, and equivalently a regularised deconvolution in the frequency domain. All three are covered below.

## Linear models: a recap

_Temporal response functions_ belong to the family of linear models, specifically convolutive linear models, applied in our case to electrophysiological data:

$$
y(t) = (x \ast \beta)(t) + \varepsilon(t)
$$

In practice the convolution is both discrete and finite. It is simply a linear combination of the input signal $x$ at different lags, weighted by the TRF coefficients $\beta$:

$$
y[n] = \sum_{k=\tau_{min}}^{\tau_{max}} x[n-k]\, \beta[k] + \varepsilon[n]
$$

where $n$ is the time index, $k$ the lag index, and $\tau_{min}$ and $\tau_{max}$ the minimum and maximum lags.

Stacking every lagged copy of $x$ as a column gives the matrix form

$$
\mathbf{y} = \mathbf{X} \boldsymbol{\beta} + \boldsymbol{\varepsilon}
$$

where $\mathbf{y}$ is the response vector, $\mathbf{X}$ the (lagged) design matrix and $\boldsymbol{\beta}$ the vector of coefficients. This is the general form of a [linear model](https://en.wikipedia.org/wiki/Linear_model), $y = X\beta$.

We usually have far more samples than features: $X$ has many more rows than columns. The least-squares solution comes from the normal equation. Left-multiply both sides by $X^\top$:

$$
X^\top y = X^\top X \beta
$$

and solve for $\beta$:

$$
\hat\beta = (X^\top X)^{-1} X^\top y
$$

The matrix $(X^\top X)^{-1} X^\top$ is the pseudo-inverse of $X$. Applying it to $y$ is a linear projection of the signal onto the space spanned by the columns of $X$.

Note what the two terms are. $X^\top X$ is the **autocovariance** of the stimulus across lags, and $X^\top y$ is the **cross-covariance** between stimulus and response. The TRF is the cross-covariance "whitened" by the stimulus autocovariance. For a white-noise stimulus, $X^\top X \propto I$ and the TRF is just the cross-correlation, which is why the earliest receptive-field estimates were reverse correlations.

## Building the design matrix

Most practical issues with TRFs live here rather than in the solver.

**Lags.** With $y[n] = \sum_k x[n-k]\beta[k]$, positive lags mean the response *follows* the stimulus. A typical window for cortical responses to speech is $-100$ to $500$ ms at 100 Hz, i.e. about 60 lags per feature. Including a few negative lags is a cheap sanity check: there should be nothing there.

**Several features.** With $F$ features and $L$ lags, $X$ has $F \times L$ columns (plus an intercept, or centre your data). Each block of $L$ columns gives the TRF of one feature. Features can be continuous (the acoustic envelope, a spectrogram band) or impulse trains (word onsets, or onsets scaled by surprisal).

**Edges and trials.** Lagging shifts the signal, so the first and last samples are filled with zeros. When you concatenate trials or stories, build $X$ *per segment* and then stack the segments. Otherwise a lag reaches across a boundary and pairs the end of one story with the beginning of the next.

**Memory.** You rarely need $X$ itself, only $X^\top X$ and $X^\top y$. Both can be accumulated segment by segment (`XtX += Xi.T @ Xi`), which keeps hours of data cheap.

```python
import numpy as np

def lag_matrix(x, lags):
    """x: (n_samples, n_features) -> (n_samples, n_features * n_lags), zero-padded."""
    n, f = x.shape
    X = np.zeros((n, f * len(lags)))
    for j, k in enumerate(lags):
        shifted = np.roll(x, k, axis=0)
        if k > 0:
            shifted[:k] = 0
        elif k < 0:
            shifted[k:] = 0
        X[:, j::len(lags)] = shifted  # column f * n_lags + j = feature f at lag k
    return X
```

## Regularisation

Neighbouring lags of a smooth stimulus are strongly correlated, so $X^\top X$ is ill-conditioned. The plain least-squares TRF then fits the noise and comes out jagged and huge. The standard remedy is **ridge regression** (Tikhonov regularisation), which penalises the norm of $\beta$:

$$
\hat\beta_\lambda = \arg\min_\beta \|y - X\beta\|^2 + \lambda \|\beta\|^2 = (X^\top X + \lambda I)^{-1} X^\top y
$$

$\lambda$ trades bias for variance: larger values give smoother, smaller TRFs that generalise better. Some practical points:

- **Standardise** features (and responses) first, so that one $\lambda$ treats every feature the same and its scale means something. Pick $\lambda$ on a log grid scaled by the eigenvalues of $X^\top X$, e.g. $10^{-2}$ to $10^{6}$ times their mean.
- **Choose $\lambda$ by cross-validation**: fit on some trials, predict the held-out ones, and keep the $\lambda$ with the best held-out prediction. If you also want an unbiased score, nest it: an inner loop picks $\lambda$, an outer loop scores.
- **Many $\lambda$ at once.** With the SVD $X = U S V^\top$, every ridge solution is $\hat\beta_\lambda = V\, \mathrm{diag}\!\left(\frac{s_i}{s_i^2 + \lambda}\right) U^\top y$. Decompose once, and each extra $\lambda$ costs almost nothing. Equivalently, use the eigendecomposition of $X^\top X$.
- **Banded ridge.** With several feature spaces (acoustics *and* linguistics), one $\lambda$ per feature space usually beats a single shared one, because each band gets its own amount of shrinkage.
- **Other priors.** Ridge prefers small coefficients. You can instead penalise roughness, e.g. a Laplacian or derivative penalty that prefers smooth TRFs, or add prior spectral information to the SVD solution. The [CNSP 2025 tutorial](/tutorials/cnsp2025/) has examples.

You can watch ridge at work, and see what it does to a known kernel at different SNRs, in the [TRF explorer](/tutorials/trfs/trf_app/).

## A signal-processing perspective

In signal processing, a multiplication in the Fourier domain is a convolution in the time domain, and vice versa.
To filter a signal (remove some of its frequency content), one can multiply two spectra:

- the signal's spectrum,
- a window over the frequencies we want to keep, which zeroes out the rest.

In the time domain, filtering is therefore a convolution of the signal with another signal: the filter _kernel_. (I will skip aliasing, discrete-time subtleties and finite versus infinite impulse responses.)

The TRF formulation is a convolution, so a TRF *is* a filter. We model the **brain as a linear, time-invariant system that transforms input signals (stimulus features) into neural responses through a transfer function**. The transfer function is the filter kernel, i.e. the TRF.

> A TRF is a linear filter applied to a stimulus to predict the response of a system. In electrophysiology, the stimulus is the input to the system (e.g. the sound wave) and the response is its output (e.g. the neural activity).

This view also gives a second estimator. Taking Fourier transforms of $y = x \ast \beta$ gives $Y(f) = X(f)B(f)$, so the transfer function is the cross-spectrum divided by the stimulus power spectrum:

$$
\hat B(f) = \frac{S_{xy}(f)}{S_{xx}(f) + \lambda}
$$

This is the frequency-domain twin of $(X^\top X + \lambda I)^{-1}X^\top y$, and it is literally a regularised Wiener deconvolution. It also explains why TRFs to a slow feature like the envelope look smooth: the stimulus has no power at high frequencies, so those frequencies of $B$ are unconstrained, and regularisation pushes them to zero.

Two consequences of the LTI assumption are worth keeping in mind:

- **Linearity.** The response to two features is the sum of their responses. Anything non-linear (adaptation, gain changes, interactions) must be built *into the regressors*: an envelope onset rather than the envelope, a feature multiplied by another, a phase-dependent weighting… That is how TRFs can capture, for instance, phase-amplitude coupling.
- **Time invariance.** The kernel is the same throughout the recording. If attention or predictability changes the response, split or weight the samples according to that factor instead of hoping the average describes it.

## Forward (encoding) models

The model above maps **stimulus → response**: a *forward* or *encoding* model. It is fitted independently for each channel (or source), and gives one TRF per feature and channel.

**What you get.**

1. **The TRF itself**, a time course (and a topography across channels) that reads like an ERP: latencies, polarities, peaks. With an impulse-train feature (word onsets), the TRF is literally a regression-based ERP that corrects for overlapping responses.
2. **Prediction accuracy**: the correlation between the predicted and the actual held-out response, per channel. It measures how much of the neural signal the features explain.

**Comparing feature sets.** The most common use of encoding models is to test whether a feature carries information *beyond* others. Fit a base model (e.g. acoustic envelope and word onsets) and a full model (base plus surprisal), and compare their cross-validated prediction accuracies. The gain is the *unique* contribution of the added feature. Two cautions:

- Compare on held-out data, with the same folds and each model's own optimal $\lambda$.
- Correlated features share variance. The unique contribution of a feature is what remains once the others are in the model, not its "total" effect.

**Interpreting coefficients.** Because the model goes in the generative direction (stimulus causes response), forward-model weights *can* be interpreted as response patterns. This is why encoding TRFs are the ones we plot as "neural responses". Interpret them on the regularised, cross-validated fit, and preferably test them against a null distribution, e.g. TRFs estimated with stimuli shuffled across trials or circularly shifted.

## Backward (decoding) models

Turn the problem around and map **response → stimulus**: a *backward* or *decoding* model reconstructs the stimulus feature from all channels jointly:

$$
\hat{s}[n] = \sum_{c} \sum_{k=\tau_{min}}^{\tau_{max}} r_c[n+k]\, g_c[k]
$$

The lags now look *forward* in the neural data: the brain responds after the stimulus, so a stimulus sample is reconstructed from the neural samples that follow it. The design matrix holds lagged copies of every channel, and the solution has the same form:

$$
\hat g = (R^\top R + \lambda I)^{-1} R^\top s
$$

**Why decode?**

- **Sensitivity.** The decoder pools information across all channels (and lags) and can exploit their covariance. It can, for example, use one channel to cancel noise that also appears on another. A single reconstruction accuracy is often more sensitive than per-channel encoding accuracies.
- **Single-trial readouts.** This is the basis of **auditory attention decoding**: reconstruct the envelope from the EEG, correlate the reconstruction with each competing talker, and pick the best match.
- **One number per condition**, convenient for group statistics.

**The catch: decoder weights are not activation patterns.** A decoder is a *filter*, not a *pattern*. Large weights can sit on channels that carry no signal at all, because they help cancel noise elsewhere. Never plot raw decoder weights as a topography of where the response is. If you need an interpretable pattern, transform the weights into the corresponding forward model ([Haufe et al., 2014](https://doi.org/10.1016/j.neuroimage.2013.10.067)):

$$
A = \Sigma_R\, \hat g\, \Sigma_{\hat s}^{-1}
$$

where $\Sigma_R$ is the covariance of the lagged neural data and $\Sigma_{\hat s}$ that of the reconstruction.

Backward models also need more regularisation in practice: $R^\top R$ is large (channels × lags) and neural channels are highly correlated, so the choice of $\lambda$ matters even more.

## Forward or backward?

| | forward (encoding) | backward (decoding) |
|---|---|---|
| maps | stimulus → each channel | all channels → stimulus |
| lags | response *after* stimulus (positive) | neural data *after* the stimulus sample |
| fits | one model per channel | one model per stimulus feature |
| many features | natural: compare feature sets | awkward: one decoder per feature |
| weights | interpretable as responses | not interpretable as-is (use Haufe) |
| strength | which features, when, where | sensitivity, single-trial readout |

In practice: use **forward models** to ask *what* the brain encodes, *when* and *where*, and to compare competing feature sets. Use **backward models** when you need a sensitive, single-number or single-trial readout of how well one feature is tracked, as in attention decoding or BCIs. Both are the same regularised regression, run in opposite directions.

## Further reading and tools

- Crosse et al. (2016), [The multivariate temporal response function (mTRF) toolbox](https://doi.org/10.3389/fnhum.2016.00604), and the companion practical guide, Crosse et al. (2021), [Linear modeling of neurophysiological responses to speech and other continuous stimuli](https://doi.org/10.3389/fnins.2021.705621).
- Holdgraf et al. (2017), [Encoding and decoding models in cognitive electrophysiology](https://doi.org/10.3389/fnsys.2017.00061).
- Haufe et al. (2014), [On the interpretation of weight vectors of linear models in multivariate neuroimaging](https://doi.org/10.1016/j.neuroimage.2013.10.067).
- My Python library [pyEEG](https://github.com/Hugo-W/pyEEG) implements lagged design matrices, ridge and multi-$\lambda$ TRFs for M/EEG with naturalistic stimuli.
- Hands-on material: the [TRF explorer](/tutorials/trfs/trf_app/) on this site and the [CNSP 2025 workshop notebooks](/tutorials/cnsp2025/), which go beyond linear TRFs.
