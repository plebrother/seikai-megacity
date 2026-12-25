# 宣传片的工具 / Tools of the promo film

[English below](#english)

宣传片长 4 分 45 秒，是一条连续的镜头路线。画面全部来自程序本身，配乐和环境音也由代码合成，没有用任何采样。

录制方式是逐帧拍摄：打开程序，把镜头移到这一帧的位置，等视野里的东西全部加载好，让城市前进六十分之一秒，再拍下画面。所以成片的流畅度不代表实时运行的帧率。

| 文件 | 作用 |
|---|---|
| `film.mjs`、`path.mjs` | 镜头路线：每一段的位置、时刻、天气，以及平滑处理 |
| `flights.json`、`streets.json` | 降落和起飞的参数，十二条街的走向 |
| `tune.mjs`、`touch.mjs`、`check.mjs` | 找不碰到任何东西的飞行路线，再检查整条路线 |
| `veil.mjs` | 检查城市全貌有没有在揭晓前露出来 |
| `record.mjs` | 逐帧录制 |
| `captions.mjs`、`finish.py` | 字幕，拼接各段并编码 |
| `watch.py`、`watchall.py`、`spots.py`、`look.py` | 检查成片里的重复帧、跳动和坏点 |
| `sound.mjs` | 沿镜头路线导出程序自己的环境音 |
| `music/score.py` | 乐谱：旋律、和弦、配器 |
| `music/band.py`、`music/dsp.py` | 乐器和声音合成 |
| `music/mix.py`、`music/effects.py`、`music/master.py`、`music/mux.py` | 演奏混音、风声和飞机声、母带、合进视频 |

录制需要先有城市数据。Python 部分用 3.11，要装 `numpy`、`scipy`、`numba`、`av`、`soundfile`、`librosa`、`Pillow` 和 `opencv-python`。

```
node promo/record.mjs piece.mp4 --from 100 --to 130 --fps 20 --px 0.6 --q high
node promo/sound.mjs work/ambience
py -3.11 promo/music/mix.py work
```

## English

The promo film is one continuous camera path of 4 min 45 s. Every picture comes from the program itself. Music and ambience are calculated by code as well, without any samples.

It was recorded frame by frame: move the camera to its place, wait until everything in view is loaded, let the city go on by a sixtieth of a second, take the picture. The smoothness of the film therefore says nothing about the frame rate while playing.

| File | Purpose |
|---|---|
| `film.mjs`, `path.mjs` | the camera path: places, hours of day and weather of every piece, smoothing |
| `flights.json`, `streets.json` | settings of the flights down to a street and up again, lines of the twelve streets |
| `tune.mjs`, `touch.mjs`, `check.mjs` | look for flights that touch nothing, then check the whole path |
| `veil.mjs` | does anything of the whole city show before the reveal |
| `record.mjs` | records frame by frame |
| `captions.mjs`, `finish.py` | captions, joining and encoding |
| `watch.py`, `watchall.py`, `spots.py`, `look.py` | look for doubled pictures, jumps and bad pixels in the result |
| `sound.mjs` | exports the program's own ambience along the path |
| `music/score.py` | the score: tunes, chords, instruments |
| `music/band.py`, `music/dsp.py` | instruments and synthesis |
| `music/mix.py`, `music/effects.py`, `music/master.py`, `music/mux.py` | play and mix, wind and aircraft, mastering, joining with the film |

The recorder needs the city data. The Python part uses 3.11 with `numpy`, `scipy`, `numba`, `av`, `soundfile`, `librosa`, `Pillow` and `opencv-python`.
