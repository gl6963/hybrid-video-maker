# Self-Hosted Font Pool (`assets/fonts/`)

To keep the Git repository lightweight (< 4 MB for fast `npx skills add`), only the compact Latin/Mono `.woff2` fonts (`Inter-400/700.woff2`, `JetBrainsMono-400/700.woff2`) and `fonts.css` are committed directly.

For full offline CJK rendering without falling back to system default fonts (`Microsoft YaHei` / `SimHei`), place the following open-source SIL OFL 1.1 CJK `.otf` files into this folder:

- `IBMPlexSansSC-Regular.otf`, `IBMPlexSansSC-SemiBold.otf`, `IBMPlexSansSC-Bold.otf` (from [IBM/plex](https://github.com/IBM/plex))
- `SourceHanSerifSC-Bold.otf`, `SourceHanSerifSC-Heavy.otf` (from [adobe-fonts/source-han-serif](https://github.com/adobe-fonts/source-han-serif))
