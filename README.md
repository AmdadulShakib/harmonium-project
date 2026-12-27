# সুর বাক্স / Sur Baksho

A playable Indian harmonium in the browser. Plain HTML, CSS and JavaScript: no build step, no internet needed.

**To play:** double-click `index.html` (Chrome, Edge or Firefox).
To put it on a website, upload this whole folder as it is.

## Playing

| Keys | What they do |
| --- | --- |
| `Z X C V B N M` and `S D G H J` | Lower octave, white and black keys |
| `Q W E R T Y U I O P [ ]` and `2 3 5 6 7 9 0 =` | Middle octave upwards |
| `Space` | Hold to push the bellows, let go to draw air in |
| `←` `→` | Scale changer |
| `↑` `↓` | Computer keys an octave higher or lower |
| `Esc` | Stop every sound |

Mouse, touch (several fingers) and MIDI keyboards work too. Turn off **Pump for me** to work the bellows yourself.

Your own lesson: Riyaz, then *Write your own sargam*. One word is one beat: `S r R g G m M P d D n N` or `সা রে গা মা`,
`.N` lower octave, `S'` upper octave, `SR` two notes in one beat, `-` hold, `,` rest, `|` bar.

## Files

| File | What is in it |
| --- | --- |
| `js/core.js` | The sound: bellows, reservoir, valves, reeds, case, room, tanpura, tabla |
| `js/engine.js` | Starts the audio, keeps the settings, records, makes WAV files |
| `js/music.js` | Swaras, ragas, taals, exercises, tunes, the sargam reader. Add your own here |
| `js/instrument.js` | Draws the harmonium and reads mouse and touch |
| `js/mechanism.js` | The moving cross-section |
| `js/app.js` | Connects everything on the page |
| `css/style.css`, `fonts/` | Look, and the Anek and Galada fonts (SIL Open Font License, texts included) |

No recorded samples are used. The reed sound is calculated, and was tuned by measuring a recording of a real harmonium
([Harmonium (C Major).wav](https://commons.wikimedia.org/wiki/File:Harmonium_(C_Major).wav), CC BY-SA 4.0), which is not part of this project.
