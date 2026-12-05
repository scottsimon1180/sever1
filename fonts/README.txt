iOS 6 Settings Web Fonts
========================

These files were converted from the exact .Helvetica NeueUI faces extracted
from the iOS 6.1.6 font collection supplied by the user.

Regular face
------------
Internal family: .Helvetica NeueUI
PostScript name: .HelveticaNeueUI
Weight: 400

Bold face
---------
Internal family: .Helvetica NeueUI
PostScript name: .HelveticaNeueUI-Bold
Weight: 700

Formats
-------
.woff2  Preferred for modern browsers.
.woff   Compatibility fallback for older WebKit/browsers.
.ttf    Original extracted standalone TrueType face; final fallback.

Recommended CSS family alias:
    "iOS6 Helvetica NeueUI"

Recommended source order in @font-face:
    WOFF2 -> WOFF -> TTF

Do not synthesize weights. Map:
    400 -> regular
    700 -> bold

iOS 6 Settings typography established during the investigation:
    Main row labels: 17px/pt, weight 700
    Right-side values: 17px/pt, weight 400
    Navigation title: 20px/pt, weight 700
    Back-button title: 12px/pt, weight 700

Notes' fonts
------------
notes-noteworthy-bold.ttf    Noteworthy-Bold    weight 700
notes-helvetica.ttf          Helvetica          weight 400
notes-helvetica-bold.ttf     Helvetica-Bold     weight 700
notes-marker-felt-thin.ttf   MarkerFelt-Thin    weight 400

The three faces Settings > Notes offers, off the iOS 6.1.1 extraction's
Fonts/Cache by ImportIOS6Assets.py: Marker Felt copied as it is, the others
lifted out of _H_Noteworthy.ttc and _H_Helvetica.ttc, table for table, into
font files of their own. Loaded only by apps/notes/notes.css, under the
aliases "iOS6 Noteworthy", "iOS6 Helvetica" and "iOS6 Marker Felt".

A note in "Noteworthy" is set in Noteworthy Bold, not the Light: see
CLAUDE.md, Notes. Do not synthesize weights here either.

notes-helvetica-bold.ttf is loaded twice more, each under a name of its
own, by a stylesheet of its own: by apps/clock/clock.css, for a city's name
and a time's figures, and by css/keyboard.css as "iOS6 Keyboard", for the
letters on the keyboard's keys (js/keyboard/view.js sets them as type on
UIKit's own caps). Weight 700 and no other.

Note:
Embedding Apple system fonts in a publicly distributed website/application
may be subject to Apple's applicable software/font licensing terms.

Faces the one-screen apps load
------------------------------
Each is the device's own file, copied or lifted by ImportIOS6Assets.py, and
is loaded only by its app's stylesheet. Each has the one weight its file is.

passbook-helvetica-neue-light.ttf
    HelveticaNeue-Light, out of _H_HelveticaNeueExtras.ttc. Weight 300.
    CSS family: "iOS6 Passbook Light". Passbook's welcome card.

gamecenter-hackensack.ttf
    Hackensack, from Game Center's own bundle. Weight 400.
    CSS family: "iOS6 Game Center Hackensack". The words GAME CENTER.

gamecenter-georgia-bold.ttf
    Georgia-Bold, the system's. Weight 700.
    CSS family: "iOS6 Game Center Georgia". Everything else on the felt.

Weather's faces
---------------
The card is set in two weights of Helvetica Neue the UI face does not have;
Weather's binary asks for both by name. Loaded only by
apps/weather/weather.css, under one family, "iOS6 Weather Neue".

passbook-helvetica-neue-light.ttf
    The same file as Passbook's, above. Weight 300. Every figure on the
    card, the days' names, the hours.

weather-helvetica-neue-medium.ttf
    HelveticaNeue-Medium, lifted out of _H_HelveticaNeueExtras.ttc by
    ImportIOS6Assets.py. Weight 500. One line: the day's high, "H: 73".

The city's name and "Updated" are the UI face's bold. Do not synthesize
weights here either.
