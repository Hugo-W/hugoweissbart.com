---
title: "Part 1: simulations, regularisation and PAC"
summary: Simulated stimuli and responses, what regularisation does to TRFs, phase-amplitude coupling, and PAC estimated with TRFs.
order: 1
math: true
toc: true
---
Notebook: [`notebooks/part_1.ipynb`](https://github.com/Hugo-W/CNSP25_tutorial_HWeissbart/blob/main/notebooks/part_1.ipynb) · [open in Colab](https://colab.research.google.com/github/Hugo-W/CNSP25_tutorial_HWeissbart/blob/main/notebooks/part_1.ipynb)

First, let's review the intuition behind Temporal Response Functions. We simulate signals, build ground-truth TRFs and convolve them with feature signals we design ourselves. This shows in particular why one may say that regularisation is not needed for impulse-like features.

## Simulating inputs and responses

We simulate three input signals (100 Hz, 30 s):

- a series of **impulses**, akin to word or phoneme onsets;
- a series of **valued impulses**, akin to word surprisal;
- a **smooth continuous** signal (white noise low-passed at 3 Hz), akin to a sound envelope.

<figure><img src="/tutorials/cnsp2025/inputs.png" alt="Three simulated input features and their autocorrelations" loading="lazy"><figcaption>The three input features (left) and their autocorrelations (right). The impulse trains are almost white, while the smooth feature is correlated over tens of lags.</figcaption></figure>

We then build three kernels, our *ground-truth* TRFs: a fast response peaking around 150 ms, a longer one around 300 ms, and a biphasic N1/P2-like response.

<figure><img src="/tutorials/cnsp2025/kernels.png" alt="Three ground-truth kernels" loading="lazy"><figcaption>Ground-truth kernels.</figcaption></figure>

Convolving each input with its kernel and summing gives the response. To make it more M/EEG-like, we add background $1/f$ noise (and optionally power in the alpha band).

## Estimating the TRF

We recall that a discrete, finite convolution can be vectorised with a design matrix $\mathbf{X} \in \mathbb{R}^{N\times k}$: $N$ samples, and $k = d \times n_{lags}$ columns for $d$ features and $n_{lags}$ lags. The model

$$
\hat{y}(t) = \sum_d (x_d \ast \beta_d)(t) = \sum_d \sum_{\tau} x_d(t-\tau)\, \beta_d(\tau)
$$

becomes $\hat{\mathbf{Y}} = \mathbf{X}\beta$, a plain linear system.

For $N > k$ ($\mathbf{X}$ much taller than wide), **no exact solution exists**, but there is a **unique solution** minimising the squared error between $\hat{\mathbf{Y}}$ and $\mathbf{Y}$. The *normal equation* reaches it through a square system:

$$
\begin{aligned}
\mathbf{Y} &= \mathbf{X}\beta \\
\mathbf{X}^\top\mathbf{Y} &= \mathbf{X}^\top\mathbf{X}\beta \\
\beta_{OLS} &= \left(\mathbf{X}^\top\mathbf{X}\right)^{-1}\mathbf{X}^\top\mathbf{Y}
\end{aligned}
$$

$\mathbf{X}^\top\mathbf{X}$ is square and symmetric, so it is invertible if all its eigenvalues are strictly positive. **Numerically**, the eigenvalues are **never exactly zero**, so the inverse can always be computed. That is not necessarily good: tiny eigenvalues blow up and the solution fits the noise. This is exactly what we mean by overfitting. A simple fix shifts the eigenvalues away from zero by adding weight to the diagonal of $\mathbf{X}^\top\mathbf{X}$, making a more pronounced "ridge":

$$
\beta_{ridge} = \left(\mathbf{X}^\top\mathbf{X} + \lambda I_k\right)^{-1}\mathbf{X}^\top\mathbf{Y}
$$

This is ridge regression, or Tikhonov regularisation.

<figure><img src="/tutorials/cnsp2025/trf-estimate.png" alt="Estimated TRFs against ground truth" loading="lazy"><figcaption>Estimated TRFs (solid) against the ground truth (dashed), small λ. The two impulse features are recovered almost perfectly. The smooth feature (biphasic kernel) is the noisy one.</figcaption></figure>

> The real question is: *what gives rise to small, close-to-zero eigenvalues of $\mathbf{X}^\top\mathbf{X}$?*

## What regularisation does

Sweeping the regularisation parameter (called `alpha` in the code, since `lambda` is a Python keyword) shows that increasing it acts *somehow* like a **low-pass filter** on the TRF of the smooth feature. For impulse features, regularisation only **scales the TRF down**.

<figure><img src="/tutorials/cnsp2025/ridge-alphas.png" alt="TRF estimates and their spectra for many regularisation values" loading="lazy"><figcaption>TRF of the smooth feature for λ from 10⁻⁴ to 10³ (left), and the power spectrum of each estimate (right). Larger λ removes the high-frequency content.</figcaption></figure>

The answer lies in $\mathbf{X}^\top\mathbf{X}$ itself. For each feature, the matrix and its eigenvalue spectrum show the problem directly. The ratio of the largest to the smallest eigenvalue is the matrix's **condition number**. A high condition number means the matrix is close to singular: small changes in the data lead to large changes in the solution, and the inversion needs regularisation to stay stable.

<figure><img src="/tutorials/cnsp2025/xtx-condition.png" alt="X transpose X and eigenvalue spectra for each feature" loading="lazy"><figcaption>$\mathbf{X}^\top\mathbf{X}$ (left) and its eigenvalues (right) for each feature. Impulse trains give a near-diagonal matrix (condition numbers 28.8 and 2.0). The smooth feature gives a broad ridge and a condition number of ~47,600.</figcaption></figure>

The [TRF explorer](/tutorials/trfs/trf_app/) on this site is a browser port of the interactive widget from this section: change the stimulus, kernel, SNR and λ, and watch the estimate.

## Phase-amplitude coupling with TRFs

How can we measure phase-amplitude relationships, such as coherence-based measures or phase-locking to amplitude modulation, **in continuous settings, while disentangling the effects of different stimulus features**?

### PAC: a short recap

A simple way to measure such coupling is to relate the phase $\theta(t)$ of a slow oscillation (e.g. $\delta$) to the amplitude $\rho(t)$ of a faster one (e.g. $\beta$), through the mean vector length of the compound analytic signal. [Hülsemann et al. (2019)](https://www.frontiersin.org/articles/10.3389/fnins.2019.00573/full) compare the common measures (see also [Seymour et al., 2017](https://www.frontiersin.org/articles/10.3389/fnins.2017.00487/full)):

- the **mean vector length** modulation index (Canolty et al., 2006):
$$
\mathrm{MI}_{MVL} = \left| \frac{1}{N}\sum_{t=1}^N \rho(t)\, e^{i\theta(t)} \right|
$$
- the **normalised** mean vector length (Özkurt & Schnitzler, 2011):
$$
\mathrm{MI}_{nMVL} = \frac{1}{\sqrt{N}} \frac{\left|\sum_t \rho(t)\, e^{i\theta(t)}\right|}{\sqrt{\sum_t \rho(t)^2}}
$$
- the **phase-locking value** (Cohen, 2008), between the slow phase and the phase $\phi_\rho$ of the slow fluctuations of the fast amplitude:
$$
\mathrm{MI}_{PLV} = \left| \frac{1}{N}\sum_{t=1}^N e^{i(\theta(t) - \phi_{\rho}(t))} \right|
$$
- the **Kullback-Leibler** modulation index ([Tort et al., 2010](https://journals.physiology.org/doi/full/10.1152/jn.00106.2010)), the divergence of the phase-binned amplitude distribution $P$ from uniform $U$:
$$
\mathrm{MI}_{KL} = \frac{D_{KL}(P\,\|\,U)}{\log N_{bins}}
$$

<figure><img src="/tutorials/cnsp2025/pac-levels.png" alt="Simulated PAC at three modulation strengths" loading="lazy"><figcaption>Modulation strength increasing from A to C (0.01, 0.5, 0.99). Top: the phase-amplitude distribution, with the KL modulation index in the title. Middle: an excerpt of the signal with the slow modulator overlaid. Bottom: the analytic signal $A_{fast}(t)e^{i\theta_{slow}(t)}$ on a polar plot, with the mean vector in red.</figcaption></figure>

These indices are **global**: they are estimated over the whole time series, averaging across time (there are no trials). There is no notion of event timing, so they cannot give a time-resolved index, or say *which* stimulus feature drives the coupling.

### Coupling locked to events

Now consider coupling that only happens *after* events, while still following the slow phase. We simulate two event-driven versions: one where every event triggers the same modulation (*onsets*, like word onsets), and one where the modulation scales with a value attached to each event (*valued*, like surprisal).

<figure><img src="/tutorials/cnsp2025/pac-events.png" alt="Global versus event-locked phase-amplitude coupling" loading="lazy"><figcaption>A: global PAC, where the amplitude follows the slow phase regardless of event timing (dashed lines). B: event-locked PAC, either "on" at every onset (green) or scaled by the event's value (pink).</figcaption></figure>

### Estimation via TRF

The key idea: build the **compound analytic signal**

$$
z(t) = \rho_{fast}(t)\, e^{i\theta_{slow}(t)} \in \mathbb{C}
$$

and use it as the *response* of a TRF, with the event features as regressors. A TRF on raw M/EEG recovers the ERP for well-separated events. In the same way, a TRF on $z(t)$ recovers an **event-related mean vector**: $|\beta(\tau)|$ is a time-resolved, feature-specific PAC. Several features enter one model, so their contributions are disentangled. This is the "complex-domain TRF" from [Weissbart & Martin (2024)](/publication/weissbart_natcomms2024/).

In the notebook, a classic epoch-based mean vector length is computed first, and you then fit the PAC-TRF yourself (the solution is hidden in a cell below). A minimal version, with the `TRFEstimator` from [pyEEG](https://github.com/Hugo-W/pyEEG):

```python
from scipy.signal import hilbert
from pyeeg.models import TRFEstimator

z = np.abs(hilbert(fast_signal)) * normalize_complex(hilbert(slow_signal))  # rho * e^{i theta}
trf = TRFEstimator(tmin=-0.2, tmax=0.6, srate=fs, alpha=1e-2)
trf.fit(np.c_[onsets, valued], z[:, None])
pac_onset, pac_valued = np.abs(trf.coef_.squeeze()).T  # time-resolved PAC per feature
```

With global coupling, both PAC-TRFs stay flat. With event-locked coupling, the onset and valued TRFs each pick up their own coupling.

## Extra tips

Three practical tips:

1. compute TRFs for as many regularisation parameters as your memory allows, pretty much **instantly**;
2. organise the lag matrix for **banded ridge** regression, i.e. a different λ per feature;
3. **weight samples** with any external signal, directly in the closed-form solution.

### 1. Many regularisation parameters at once

With the SVD, the solution for many λ costs almost nothing beyond a single decomposition:

$$
\begin{aligned}
U, S, V^\top &= \mathrm{svd}(X) \\
\beta_\lambda &= V\, \mathrm{diag}\!\left(\frac{s_i}{s_i^2 + \lambda}\right) U^\top Y
\end{aligned}
$$

or, from the (smaller) covariance matrix:

$$
\begin{aligned}
U, S, U^\top &= \mathrm{svd}(X^\top X) \\
\beta_\lambda &= U\, \mathrm{diag}\!\left(\frac{1}{s_i + \lambda}\right) U^\top X^\top Y
\end{aligned}
$$

> With many participants, you can get the equivalent of a grand-average TRF by concatenating *all* X and Y into one big model. That may not fit in memory. Instead, accumulate $X^\top X$ and $X^\top Y$ as you go, since $X^\top X = \sum_i X_i^\top X_i$ over participants $i$.

### 2. Banded ridge

The design matrix is already organised *per feature*: blocks of columns, each the lagged matrix of one feature. So the scalar penalty can become a diagonal matrix $\Lambda = \mathrm{diag}(\lambda_1 \mathbf{1}, \dots, \lambda_d \mathbf{1})$, with one $\lambda_j$ *per feature* (or per feature space):

$$
\beta = \left(X^\top X + \Lambda\right)^{-1} X^\top Y
$$

### 3. Weighted samples

Samples can also be weighted with a vector $\mathbf{w} \in \mathbb{R}^N$, with $W = \mathrm{diag}(\mathbf{w})$:

$$
\beta_w = \left(X^\top W^\top W X\right)^{-1} X^\top W^\top W\, Y
$$

The weights could be the inverse variance of samples across channels, a hand-engineered error signal, or any external signal used to *modulate* how much each sample counts. This includes the ongoing neural phase, which gives phase-dependent TRFs.

### Other solvers: conjugate gradient

So far we used the least-squares solution, sometimes with an L2 penalty on the coefficients. Other constraints exist (L1, or mixed L1/L2), and so do other solvers, such as iterative ones like boosting ([Eelbrain](https://eelbrain.readthedocs.io)) or conjugate gradient. Conjugate gradient on the ridge normal equations never forms an inverse, and for large matrices it can be faster than the SVD approach.

```python
from scipy.sparse.linalg import LinearOperator, cg

def conjugate_gradient_solver(X, y, ridge=0.0):
    k = X.shape[1]
    A = LinearOperator((k, k), matvec=lambda b: X.T @ (X @ b) + ridge * b)
    beta, info = cg(A, X.T @ y)
    return beta
```

<figure><img src="/tutorials/cnsp2025/cg-solver.png" alt="TRFs estimated with conjugate gradient" loading="lazy"><figcaption>The three TRFs estimated with conjugate gradient (λ = 3).</figcaption></figure>

Next: [part 2, real MEG data](/tutorials/cnsp2025/part2/).
