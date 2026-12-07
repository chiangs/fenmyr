import fs from 'node:fs';
import path from 'node:path';

// Stand-ins for Claude Code and whisper.cpp in ~/.local/bin of a data folder, where the real ones usually live, so every
// smoke file asks Myra and transcribes the same way on a machine with neither. whisper.cpp's is also named outright
// by the caller, because a real one on PATH would be found first. Returns where each one is.
export function writeStandIns(data: string) {
  const bin = path.join(data, '.local/bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(
    path.join(bin, 'claude'),
    `#!/bin/sh
if [ "$1" = mcp ]; then echo "claude.ai Mobbin: https://mobbin - ✓ Connected"; echo "claude.ai higgsfield: https://h - ! Needs authentication"; exit 0; fi
case "$*" in *'--tools Read,Glob,Grep'*)
  cat > "${data}/explain-prompt.txt"; pwd > "${data}/explain-cwd.txt"; shift; echo "$@" > "${data}/explain-args.txt"
  printf '%s\\n' '{"type":"result","is_error":false,"result":"I read \`src/App.tsx\`. It shows the heading.\\nNext: change the words in it."}'
  exit 0;;
*stream-json*)
  echo 'export function App() { return <h1>Built</h1>; }' > src/App.tsx
  echo '{"type":"assistant","message":{"content":[{"type":"tool_use","name":"Write","input":{"file_path":"'"$PWD"'/src/App.tsx"}}]}}'
  printf '%s\\n' '{"type":"result","is_error":false,"result":"I built it.\\nNEXT: Add a total | Show a receipt\\nCARDS: none"}'
  exit 0;;
esac
cat > "${data}/prompt.txt"; echo "$@" > "${data}/args.txt"; pwd > "${data}/cwd.txt"; rm -rf "${data}/seen"; cp -r . "${data}/seen"
echo '{"type":"result","is_error":false,"result":"{\\"say\\": \\"hi from fake claude\\"}","usage":{"input_tokens":10,"cache_read_input_tokens":5,"output_tokens":3},"total_cost_usd":0.01}'
`,
    { mode: 0o755 },
  );
  const whisper = path.join(bin, 'whisper-cli'),
    model = path.join(data, 'model.bin');
  fs.writeFileSync(
    whisper,
    `#!/bin/sh
for a; do case "$a" in *.wav) head -c 4 "$a" > "${data}/wav-magic.txt";; esac; done
echo " [BLANK_AUDIO] hello from whisper"
`,
    { mode: 0o755 },
  );
  fs.writeFileSync(model, 'x');
  return { whisper, model };
}
