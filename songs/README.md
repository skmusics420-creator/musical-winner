# Published Songs page (/songs/)

Two small files control this page. Edit them, push the deploy repo, done.

## Add a song — `songs.json`

A list of songs. Each entry:

```json
{ "title": "My Song", "artist": "Artist Name", "file": "my-song.mp3", "art": "my-song.jpg" }
```

- `file` — the audio file name. Put the MP3/WAV file in this same `songs/` folder.
- `art` — optional cover image in this folder. Leave it out for no cover.
- The page builds the player, cover and a "Copy link to this song" button by itself.
- Empty list `[]` shows the friendly "No songs published yet" state.

## Artist header — `artist.json`

Shown above the songs when filled in:

```json
{
  "name": "Artist Name",
  "bio": "One or two lines about the artist.",
  "photo": "photo.jpg",
  "links": { "instagram": "https://…", "youtube": "https://…", "spotify": "https://…" }
}
```

- `photo` — an image file in this folder (square works best). Empty = no photo.
- `links` — any of: instagram, youtube, spotify, tiktok, x, soundcloud, website.
  Empty links are hidden. You can delete `artist.json` entirely and the page
  falls back to the plain SK-Music-Studio header.
