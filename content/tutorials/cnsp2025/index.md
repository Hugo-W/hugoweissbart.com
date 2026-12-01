---
title: "Bridging complexity in neural dynamics: CNSP 2025 workshop"
summary: Workshop tutorial (CNSP 2025, online) on extending TRF analysis beyond the linear framework, with phase-amplitude coupling, banded ridge and weighted samples. Notebooks, data and code are public.
date: '2025-09-02'
---
Material for the tutorial session I led at the [CNSP 2025 workshop](https://cnspworkshop.net) (Cognition and Natural Sensory Processing), given online on 2 September 2025.

**Repository:** [github.com/Hugo-W/CNSP25_tutorial_HWeissbart](https://github.com/Hugo-W/CNSP25_tutorial_HWeissbart). It has two notebooks, helper code and download links for the data. You can run it locally or open the notebooks directly in [Colab (part 1)](https://colab.research.google.com/github/Hugo-W/CNSP25_tutorial_HWeissbart/blob/main/notebooks/part_1.ipynb) and [Colab (part 2)](https://colab.research.google.com/github/Hugo-W/CNSP25_tutorial_HWeissbart/blob/main/notebooks/part_2.ipynb).

The two pages that follow are a written walk-through of the notebooks, with their figures.

## Objectives

Temporal Response Function (TRF) analysis gives "evoked potential"-like responses from continuous recordings and arbitrary stimulus signals, for very different event and predictor structures. The tutorial first briefly reviews the basics: the model equations, how to solve them, and regularisation strategies, including adding prior spectral information to an SVD-based TRF solution.

Building on this, it uses **non-linear mappings** to build more complex signals. These let linear convolutional models extract precise temporal responses to sophisticated neural features, such as phase clustering and **phase-amplitude coupling** (PAC). It also introduces a technique that **weights the samples** entering the TRF estimate by the ongoing neural phase or other stimulus-bound data, which gives hierarchical representations of stimulus dependencies.

## Contents

1. [Part 1, simulations](/tutorials/cnsp2025/part1/): simulating stimuli and responses, why regularisation matters (and when it does not), PAC recap, PAC estimated with TRFs, and extra tips (many λ at once, banded ridge, weighted samples, conjugate gradient).
2. [Part 2, real MEG data](/tutorials/cnsp2025/part2/): audiobook MEG, acoustic and word-level features, and feature-based PAC TRFs.

## Setup

Python ≥ 3.10 (the tutorial was tested with 3.12). Install with `pip install -r requirements.txt`, or create the environment with `mamba create -n cnsp -f environment.yaml`. The notebooks download the data themselves: one preprocessed MEG participant from [OSF](https://osf.io/gsvbd/files/), with more subjects in the paper's [Figshare dataset](https://doi.org/10.6084/m9.figshare.24236512.v1).

The data and part of the method come from [Weissbart & Martin (2024), *Nature Communications*](/publication/weissbart_natcomms2024/). For the linear-model background, see the [TRF tutorial](/tutorials/trfs/) on this site.
