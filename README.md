# Reach Sudan

Humanitarian aid allocation and scenario simulation — built at OxHack 2026, University of Oxford.

## Why we built it

When humanitarian supplies are limited, deciding where to send them is only half the problem. Delays can change which communities need help most and how much demand remains unmet.

We built Reach Sudan to explore the cost of waiting and compare different approaches to distributing aid under constrained resources.

## What it does

- Simulates delivery delays and supply constraints over a seven-day horizon.
- Compares proportional, greedy and optimised allocation strategies.
- Measures unmet person-days, demand coverage, remaining stock and the marginal cost of delay.
- Presents the results through an interactive dashboard.

## Architecture

The React/Vite frontend provides scenario controls and visualises the results. A Python/FastAPI backend handles simulation, resource allocation and metric calculation.

The main idea is to separate the allocation policy from the simulation so different strategies can be evaluated under comparable conditions.

## Scope

This is a hackathon decision-support prototype, not an operational humanitarian logistics system. Its scenario results depend on input data and modelling assumptions and should not be interpreted as validated field predictions.
