# ECA entry & fuel change-over calculator

Phone web app for marine engineers. It uses the phone GPS (or typed position, course and speed) to estimate:

- distance and time to the nearest Emission Control Area boundary (shortest distance and along the present course)
- entry and exit time in UTC and ship (phone) time
- when to start the HSFO → LSFO change-over, from consumption, service-system quantity and sulphur contents (linear blending, 0.1 h steps)

Open the site on an iPhone in Safari, then Share → Add to Home Screen. After the first visit it also works offline.

ECAs: North American (Pacific, Atlantic/Gulf, Hawaii), US Caribbean, North Sea & Baltic, Mediterranean, Norwegian Sea, Canadian Arctic. Sources are listed in the app. For planning only: check against ECDIS and current regulations.

Coastline: Natural Earth via world-atlas (ISC licence, see LICENSE-world-atlas.txt). topojson-client (ISC).
