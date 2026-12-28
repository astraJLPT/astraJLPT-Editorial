# astraJLPT offline edition

Download **all four ZIPs** for the complete site. Extract each into **the same folder**, merging the `astraJLPT` directories. These are ordinary ZIP files. No split-archive utility is needed. Allow about 10 GB for the downloads and extracted site together.

| ZIP | Contents |
| --- | --- |
| `astraJLPT-part1-site.zip` | Website, written and listening PDFs with and without rubi, scans, fonts, images, explanations, translations, transcripts, EPUBs, subtitles and local server |
| `astraJLPT-part2-N1.zip` | Original N1 listening recordings |
| `astraJLPT-part3-N2.zip` | Original N2 listening recordings |
| `astraJLPT-part4-N3.zip` | Original N3 listening recordings |

For written practice alone, part 1 is enough. GitHub's automatic source code archives contain the development repository. Use the numbered ZIPs above for offline practice. You can verify the downloads against `SHA256SUMS.txt`.

## Run on your computer

1. Have Python 3 installed before disconnecting. No additional packages or downloads are needed.
2. Open a terminal in the folder containing `serve.py` and the merged `astraJLPT` folder.
3. Run `py serve.py --open` on Windows or `python3 serve.py --open` on macOS or Linux.
4. Keep the terminal open while studying. If the browser does not open, visit http://127.0.0.1:8766/ . Press Ctrl+C in the terminal to stop the server.

Use the same browser profile, hostname and port each time to keep your progress. The online site and your offline copy have separate browser storage. Opening HTML files directly can prevent translations, explanations and saved progress from working.

## Self-host

Serve the contents of the merged `astraJLPT/` directory with a static HTTP server. You can use a subdirectory. Keep the folder structure and enable byte ranges for seeking in M4A files (MIME type `audio/mp4`). The included Python server listens on this computer only.

All practice content works offline. External citations and project links still open their original websites. If audio is missing, check that the matching M4A, EPUB and SRT files are together under `astraJLPT/exams/<level>/<year-month>/`.
