export const SH = `
# One job: minutes 10 to 20 of the film, in one version.
# A key frame every 4 seconds lets the player change version there.
ffmpeg -ss 600 -t 600 -i fog.mov -an \\
  -vf scale=-2:1080 -c:v libx264 -preset veryslow \\
  -b:v 3500k -maxrate 4200k -bufsize 7000k \\
  -force_key_frames "expr:gte(t,n_forced*4)" -output_ts_offset 600 \\
  -f hls -hls_time 4 -hls_playlist_type vod \\
  -hls_segment_filename '3500_01_%04d.ts' 3500_01.m3u8`
export const HLS = `
#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=360000,RESOLUTION=426x240
0300.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=1200000,RESOLUTION=640x360
1000.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=4200000,RESOLUTION=1920x1080
3500.m3u8`
export const TS = `
interface Version { bits: number; playlist: string }

// Runs before each piece. Versions are sorted from small to large.
function choose(versions: Version[], line: number, buffered: number): Version {
  const safe = buffered > 20 ? 0.8 : 0.5            // little in hand? be careful
  const fits = versions.filter(v => v.bits <= line * safe)
  return fits.at(-1) ?? versions[0]                 // nothing fits: take the smallest
}

// The slower of the last two pieces, so one lucky burst doesn't fool it.
const lineSpeed = (last: { bits: number; seconds: number }[]) =>
  Math.min(...last.slice(-2).map(p => p.bits / p.seconds))`
