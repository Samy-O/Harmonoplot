# Harmonograph Plotter

A small static browser app for exploring damped harmonograph curves and exporting them as SVG.

## Run

From this directory:

```sh
python3 -m http.server 8000
```

Open `http://localhost:8000`. There is no build step or runtime dependency.

Adjust the frequencies, damping, phase, duration, and point count, then choose **Export SVG**. The SVG uses the selected paper size in millimetres and preserves the preview's path order and placement.
