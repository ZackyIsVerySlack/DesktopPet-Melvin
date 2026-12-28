// 把新生成的 19 条配音落到 voice-raw，键名即 VoiceKey。
import { writeFileSync } from 'node:fs';

const CLIPS = {
  happy: 'https://aka.doubaocdn.com/s/5VaG5yUJIz',
  waving: 'https://aka.doubaocdn.com/s/uhDC2Ocuxh',
  jumping: 'https://aka.doubaocdn.com/s/RlFg7ksNDV',
  failed: 'https://aka.doubaocdn.com/s/8aAetVBXzL',
  notify: 'https://aka.doubaocdn.com/s/0cZi7FSxKj',
  eat: 'https://aka.doubaocdn.com/s/uC0Xwi7D1n',
  showoff: 'https://aka.doubaocdn.com/s/HE90a2SWWv',
  hour1: 'https://aka.doubaocdn.com/s/YVmmFZRZK9',
  hour2: 'https://aka.doubaocdn.com/s/Uj1OmTgqMV',
  hour3: 'https://aka.doubaocdn.com/s/GFbLdAwuWF',
  hour4: 'https://aka.doubaocdn.com/s/UOQNcF44qn',
  hour5: 'https://aka.doubaocdn.com/s/0nYsAFq8WW',
  hour6: 'https://aka.doubaocdn.com/s/SMCUqRd5NO',
  hour7: 'https://aka.doubaocdn.com/s/XVNWmYoQvn',
  hour8: 'https://aka.doubaocdn.com/s/SpVn7Qq91i',
  hour9: 'https://aka.doubaocdn.com/s/AjtHNlwfyf',
  hour10: 'https://aka.doubaocdn.com/s/dYlToOVDCh',
  hour11: 'https://aka.doubaocdn.com/s/QPXwynb2Z4',
  hour12: 'https://aka.doubaocdn.com/s/rZUVhKyrIN',
};

for (const [key, url] of Object.entries(CLIPS)) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${key} ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(`D:/CustomTools/MEL/work/voice-raw/${key}.wav`, buf);
  console.log(`${key}: ${(buf.length / 1024).toFixed(0)}KB`);
}
