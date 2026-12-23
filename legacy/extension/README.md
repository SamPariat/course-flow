# CourseFlow Speed

A small extension for Chrome and Edge on a computer. It lets the speed buttons in your CourseFlow player run YouTube
lectures at up to 4x.

## Install

CourseFlow makes this extension for you, with your site's address already on its list: open Settings, **YouTube speed** (or press
a speed above 2x in the player, then **Add it**), and follow the steps there.

From the source instead: open `chrome://extensions` (or `edge://extensions`), turn on **Developer mode**, press **Load unpacked**
and choose this `extension` folder. Keep the folder where it is. Then press the extension's icon and add your site's address;
`localhost` is already there.

## Updating

Download it again and load the new folder. From version 1.1 a new copy replaces the old one and keeps your list. Version 1.0 has to be
removed by hand on the extensions page.

## What it does, and does not do

- It changes the speed only in YouTube players that sit inside the addresses on your list. A site that is not on it is told only
  that, and its address appears in the extension's window, where you allow it or not. No site can add itself.
- It collects nothing and sends nothing. It stores your list and the last address that asked, on this computer.
- It never speeds up, skips or hides adverts.
- Turn it off from its icon and YouTube goes straight back to its own speeds.

YouTube's developer rules tell sites not to modify its player. Everyone who can open your site can download this from it, so
keep the site to yourself and people you know, and do not put this in an extension store. YouTube can
change its player at any time, and then this may stop working. CourseFlow works fully without it, at up to 2x.
