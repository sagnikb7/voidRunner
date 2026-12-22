# Audio assets

- `radio/*.mp3`: legacy synthwave Flight Radio set supplied for this project by the user; re-encoded from 192 kbps to 128 kbps CBR stereo MP3 at 44.1 kHz. Retained on disk and selectable via `CONFIG.radio.playlist = 'synthwave'`.
- `radio/space/*.mp3`: active eerie deep-space Flight Radio set (`Deep_Orbit.mp3`, `Void_Signal.mp3`, `Event_Horizon.mp3`) supplied by the user; re-encoded from 192 kbps to 96 kbps CBR stereo MP3 at 44.1 kHz with metadata stripped for ~50% smaller lazy-loaded downloads. Selected by default via `CONFIG.radio.playlist = 'space'`.
- `crash-explosion.wav`: “Explosion” by Kutejnikov, released under CC0 on [OpenGameArt](https://opengameart.org/content/explosion-8). The original WAV is kept because it is already only 65.5 KB.
- `boost/*.ogg`: start, loop, and end clips from “Racing Speed Boost Sound” by Iwan Gabovitch (qubodup), licensed CC-BY 3.0 on [OpenGameArt](https://opengameart.org/content/racing-speed-boost-sound). Attribution: Iwan Gabovitch (qubodup).
