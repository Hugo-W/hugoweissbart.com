---
title: "Part 2: feature-based PAC on real MEG"
summary: Audiobook MEG, acoustic and word-level features, and phase-amplitude coupling TRFs per linguistic feature.
order: 2
math: true
toc: true
---
Notebook: [`notebooks/part_2.ipynb`](https://github.com/Hugo-W/CNSP25_tutorial_HWeissbart/blob/main/notebooks/part_2.ipynb) · [open in Colab](https://colab.research.google.com/github/Hugo-W/CNSP25_tutorial_HWeissbart/blob/main/notebooks/part_2.ipynb)

This time we load real MEG data and try the feature-based phase-amplitude coupling (PAC) extraction designed in [part 1](/tutorials/cnsp2025/part1/). If time allows, we then try to separate the brain's response to acoustic edges around uncertain versus more certain words, to see whether top-down linguistic information affects lower-level envelope tracking.

## Data

The MEG data were recorded at the Donders Institute while participants listened to Dutch audiobook stories (data from [Weissbart & Martin, 2024](/publication/weissbart_natcomms2024/)). The notebook downloads them automatically from [OSF](https://osf.io/gsvbd/files/):

- one participant (sub-019 in the original dataset), preprocessed: low-pass filtered, downsampled to 200 Hz, and cleaned of eye components with ICA;
- the events file, whose trigger values encode which story starts at a given sample;
- a single HDF5 file, `predictors.hdf5`, with the stimulus features for every story.

More participants are available in the paper's [Figshare dataset](https://doi.org/10.6084/m9.figshare.24236512.v1).

## Stimulus features

`predictors.hdf5` holds one matrix of features per story, under two keys:

- `acoustic`: the smooth continuous feature, here only the speech **envelope**;
- `wordlevel`: impulse-like time series of word-level features, nine columns in this order:
    - **word onset**, the always-on feature;
    - the valued features: **surprisal**, **entropy**, **KL divergence**, **prediction error** (surprisal weighted by precision, ~1/entropy), **word frequency**, syntactic **depth** in the constituency tree, and the numbers of **closing** and **opening** branches at the current word.

<figure><img src="/tutorials/cnsp2025/features.png" alt="Acoustic envelope and word onsets for the first ten seconds of a story" loading="lazy"><figcaption>The first 10 s of one story: acoustic envelope and word onsets, at 100 Hz.</figcaption></figure>

## From MEG to the compound analytic signal

After resampling the MEG to 100 Hz, we extract the **phase of a low-frequency band** and the **amplitude of a high-frequency band**: in the notebook, theta (4–7 Hz) and low gamma (30–49 Hz), with band-pass filters and the Hilbert transform. Together they give the compound analytic signal

$$
z(t) = \rho_{high}(t)\, e^{i\phi_{low}(t)} \in \mathbb{C}
$$

In a trial-based design, PAC would be the mean vector length over trials (Canolty et al., 2006):

$$
C = \left| \frac{1}{N}\sum_{t=1}^N \rho(t)\, e^{i\phi(t)} \right|
$$

By analogy with how a TRF on raw M/EEG exactly recovers ERPs for well-separated events, a TRF on $z(t)$ recovers the PAC **of each stimulus feature**, time-resolved over lags.

The MEG segments are then cut per story, using the story onsets from the trigger channel, and ordered like the feature list. Each element of the list is one story, with features and MEG aligned sample by sample.

## Computing the PAC-TRF

A wrapper around the part 1 code (`TRFEstimator` from [pyEEG](https://github.com/Hugo-W/pyEEG)) handles the lists of stories and gives quick plots:

```python
from pyeeg.models import TRFEstimator

trf = TRFEstimator(tmin=-0.2, tmax=0.6, srate=100, alpha=1.0)
trf.fit(X, Y)       # lists of (n_samples, n_features) and complex (n_samples, n_channels), one per story
fig = trf.plot()    # |coefficients| = time-resolved PAC per feature and sensor
```

The exercise: fit the PAC-TRF for **word onsets**, **surprisal** and **entropy**, and compare their time courses and topographies. In the paper (panel g below), word **entropy** and the number of **closing syntactic constituents** were the features linked to phase-amplitude coupling, suggesting a role in temporal prediction and in aligning cortical oscillations during speech processing.

<figure><img src="/publication/weissbart_natcomms2024/featured.png" alt="Overview figure of Weissbart and Martin 2024" loading="lazy"><figcaption>Figure 1 from Weissbart &amp; Martin (2024), <i>Nature Communications</i>, CC-BY 4.0. Panels e–g show the complex-domain TRF pipeline used here.</figcaption></figure>

The full analysis, with more participants and statistics, is in the [paper](/publication/weissbart_natcomms2024/) and its [code](https://github.com/Hugo-W/feature-PAC).
