# Strayfold

The streets are empty, the giants are awake, and the walking tour is still on.

**Play it in a browser: https://fredfesty.github.io/strayfold/**

![Title](docs/title.jpg)

An original rescue game seen from very far above. You are a tour guide with an orange umbrella. Walk past the houses,
collect a long line of people, and lead them back to the aircraft before the clock runs out, without letting any of
eight kinds of giant get near the line. Fifteen towns, three levels of difficulty, 60 people to find by name.

It is written in the spirit of the overhead crowd-rescue games of the late 2000s. Its name, towns, giants, characters,
story, pictures and music were all made for this game, and it contains no satellite or aerial imagery.

| | Keyboard and mouse | Gamepad |
|---|---|---|
| Walk | arrows or WASD, or hold the mouse button | stick |
| Run | Shift, or right mouse button | A |
| Huddle the line together | Space | B |
| Heat glass: who is still indoors | Q | X |
| Use an item, leave town | E, Enter | Y |
| Zoom | wheel, + and − | |
| Pause | Esc or P | Start |

M sound, 0 full screen, 9 picture quality. Touch controls appear on phones and tablets.

![Canals](docs/canals.jpg)
![Night market](docs/night.jpg)

## How it is made

One self-contained `index.html`, no libraries. Every town is planned in code (`src/city`), built as a model, and
"photographed" once from above by the graphics card (`src/gfx/bake.js`). While you play, only that photograph, the
leaning buildings and the moving things are drawn. Music and sounds are written as notes for a software synthesizer
(`src/audio`).

    node tools/bake.mjs                    # sculpt the models (needed once after cloning)
    node tools/build.mjs                   # write index.html
    node tools/play.mjs normal 3 aubry     # a pretend player plays a town (sh tools/plays.sh normal 3 for all)
    node tools/reach.mjs                   # every street can be reached
    node tools/page.mjs                    # the real page by keys, mouse, touch and pad, volumes included
    node tools/songs.mjs                   # every tune and sound is in range
    node tools/thumbs.mjs                  # small pictures for the itinerary

A push to `main` publishes the committed `index.html`.

Fonts: Josefin Sans and Limelight, SIL Open Font License, licences in `assets/fonts`.
