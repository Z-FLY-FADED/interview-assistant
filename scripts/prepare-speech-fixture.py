from pathlib import Path
import wave
import numpy as np

source=Path('tests/fixtures/speech-question.wav')
target=Path('.test-data/speech-stream.wav')
target.parent.mkdir(exist_ok=True)
with wave.open(str(source),'rb') as wav:
    assert wav.getsampwidth()==2
    data=np.frombuffer(wav.readframes(wav.getnframes()),dtype='<i2').reshape(-1,wav.getnchannels()).mean(axis=1)
    old_rate=wav.getframerate()
new_rate=48000
samples=np.interp(np.arange(int(len(data)*new_rate/old_rate))*old_rate/new_rate,np.arange(len(data)),data).astype('<i2')
samples=np.concatenate([samples,np.zeros(new_rate*3,dtype='<i2')])
with wave.open(str(target),'wb') as wav:
    wav.setnchannels(1);wav.setsampwidth(2);wav.setframerate(new_rate);wav.writeframes(samples.tobytes())
print(f'Local speech fixture prepared: {len(samples)/new_rate:.1f}s')
