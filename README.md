# Super Echo Run — Voice-Powered Mario Platformer

A creative **Mario-style** side-scrolling web game controlled by your **microphone sound intensity**.

## Features

- **Instant Mic Start**: Click **Allow Microphone & Play**, grant browser microphone access, and the game launches immediately.
- **Sound-Intensity Jump & Hangtime**: Soft sounds perform quick Mario hops; louder and sustained sounds launch you higher and keep you in the air longer.
- **Classic Mario Gameplay**:
  - Leap over chasms and onto **Green Warp Pipes**.
  - Head-bonk **Brick & `?` Mystery Blocks** from below for coins and **Star Shields**.
  - Stomp patrolling **Goomba Slimes** from above and launch off **Bounce Mushrooms**.
  - Reach **Checkpoint Flagpoles** to advance across themed worlds (`World 1-1` through `World 1-4`).
- **Live Voice Controls**: Real-time intensity bar, `Mic Boost` gain slider, manual room-noise calibration, and a **Space / Tap** fallback mode.

## Local Run

```sh
python -m http.server 8080
```

Open `http://localhost:8080` in your browser.

## Deploy to Netlify

1. Drag and drop this folder into [Netlify Drop](https://app.netlify.com/drop) or connect your Git repo.
2. `netlify.toml` is pre-configured with `publish = "."` and `Permissions-Policy = "microphone=(self)"`.
