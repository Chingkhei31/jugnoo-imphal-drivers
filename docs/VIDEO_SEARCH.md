# Video search – design note (not built)

Status: architecture only. Nothing here is in the app, and nothing here slows it down.

## Goal
Find moments in a video (for example office CCTV or a phone recording) where a registered
driver appears, using the same face fingerprints as Photo search.

## How it would work
1. **Where it runs:** in the Admin's or Manager's browser, on the Photo search page, in a new
   "Search a video" tab. The video file never leaves the device, as with photos.
2. **Frames, not the whole video:** the browser plays the video hidden and takes one still frame
   every 1–2 seconds (`<video>` + `canvas`, or `requestVideoFrameCallback`). A 10-minute video is
   about 300–600 frames.
3. **Faces in each frame:** the same face-api tools find faces and make a fingerprint for each.
   Work happens in a Web Worker (with OffscreenCanvas) so the page stays usable; a progress bar
   shows "frame 120 of 450".
4. **Matching:** each fingerprint is compared with the existing face index (already in memory on
   that page). Matches of the same driver close in time are grouped into one "appearance":
   start time, end time, best similarity, best frame.
5. **Results:** a list of possible matches per driver, each with its timestamps and a still
   frame; clicking a timestamp jumps the video there. The same warning and "Confirm identity…"
   step as Photo search apply.
6. **Records:** one activity entry per video search (number of frames, drivers found, best
   similarity) – the video and the frames are not uploaded or kept.

## Limits to expect
- Speed depends on the device: roughly 2–10 frames per second on a recent phone or laptop with
  WebGL, so a long video can take minutes. Sampling every 2 seconds keeps it reasonable.
- CCTV faces are often small, side-on or blurred; similarity scores will be lower and more
  "weak" results will need careful checking.
- Very large files (over ~500 MB) may not open on phones; trimming the video first helps.

## What it would need
- No new paid service and no new backend storage: it reuses the face index and the
  `faceSearchLog` / `faceConfirm` actions (a `video` flag would be added to the log entry).
- About 1–2 days of work to build and test when wanted.
