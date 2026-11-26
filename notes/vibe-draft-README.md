# Hugo Weissbart's Website - New Minimal Structure

This is the new minimal static website structure for Hugo Weissbart's research website. The site is built entirely with custom HTML, CSS, and JavaScript, without relying on third-party site builders like Hugo.

## Project Structure

```
new_site/
├── src/                      # Source files (templates, styles, scripts)
│   ├── index.html            # Main landing page template
│   ├── research.html         # Research page template
│   ├── talks.html            # Talks page template
│   ├── tutorials.html        # Tutorials page template
│   ├── about.html            # About page template
│   ├── styles.css            # Main stylesheet
│   └── js/                   # JavaScript files
│       ├── main.js           # Main JavaScript functionality
│       ├── research.js       # Research page specific JS
│       ├── talks.js          # Talks page specific JS
│       ├── tutorials.js      # Tutorials page specific JS
│       ├── about.js          # About page specific JS
│       └── brain.js          # 3D brain visualization (placeholder)
├── scripts/                  # Build scripts
│   ├── parse_markdown.py     # Parse markdown files from old Hugo site
│   ├── build_site.py         # Build the static website
│   └── build.sh              # Shell script to automate the build process
├── content/                  # Original content from Hugo site (to be parsed)
├── parsed_content/           # Parsed markdown content (generated)
├── transformed_content/      # Transformed content for new site (generated)
└── public/                   # Built website (output directory)
```

## Features

### Current Features
- **Minimal Static Structure**: Clean HTML, CSS, and JavaScript without third-party dependencies
- **Responsive Design**: Works on mobile and desktop devices
- **Content Management**: Parse existing markdown content from the old Hugo site
- **Build Automation**: Scripts to automate parsing and building the site
- **Modular JavaScript**: Separate JS files for different page types

### Future Features (Planned)
- **3D Brain Visualization**: Interactive 3D brain model using Three.js
- **Clickable Cortices**: Each brain region will be clickable and lead to related content
- **Kuramoto Model Network**: Overlay of synchronized nodes flickering like fireflies
- **Dynamic Content Loading**: Load content from markdown files dynamically

## Getting Started

### Prerequisites
- Python 3.x
- pip (Python package manager)
- Required Python packages: `pyyaml`, `markdown`

### Installation

1. **Clone the repository** (if not already done):
   ```bash
   git clone https://github.com/Hugo-W/hugoweissbart.com.git
   cd hugoweissbart.com
   ```

2. **Install Python dependencies**:
   ```bash
   pip3 install pyyaml markdown
   ```

3. **Build the website**:
   ```bash
   cd new_site
   bash scripts/build.sh
   ```

4. **View the website**:
   - Open `public/index.html` in your browser
   - Or run the development server:
     ```bash
     bash scripts/serve.sh
     ```
     Then open `http://localhost:8080` in your browser

## Content Management

### Adding New Content

1. **Publications**: Add markdown files to the `content/fr/publication/` directory
2. **Talks**: Add markdown files to the `content/fr/talk/` directory
3. **Tutorials**: Add markdown files to the `content/fr/courses/` or `content/fr/post/` directory
4. **About**: Edit the content in `content/fr/home/about.md`

### Markdown Format

All content files should use YAML front matter for metadata:

```markdown
---
title: "Your Title"
authors: ["Author 1", "Author 2"]
date: "2023-01-01"
tags: ["tag1", "tag2"]
---

Your content here in markdown format.
```

## 3D Brain Visualization

### Implementation Plan

1. **Add Three.js library**: Include Three.js for 3D rendering
2. **Load brain models**: Add 3D brain models (to be provided)
3. **Create clickable regions**: Map brain regions to clickable areas
4. **Implement Kuramoto model**: Add synchronized node visualization
5. **Connect to content**: Link brain regions to related research content

### Brain Model Requirements

- 3D brain model in a compatible format (OBJ, GLTF, etc.)
- Region mapping data (which vertices belong to which cortical areas)
- Connection data for network visualization

### Kuramoto Model Implementation

The Kuramoto model will be used to simulate synchronized activity:
- Each node represents a neural population
- Nodes have natural frequencies and are coupled to their neighbors
- The phase synchronization will be visualized as flickering lights
- The synchronization patterns can represent functional connectivity

## Customization

### CSS Styling
Edit `src/styles.css` to customize the appearance of the website.

### JavaScript Functionality
- `src/js/main.js`: Main functionality and utilities
- `src/js/research.js`: Research page specific features
- `src/js/talks.js`: Talks page specific features
- `src/js/tutorials.js`: Tutorials page specific features
- `src/js/about.js`: About page specific features
- `src/js/brain.js`: 3D brain visualization (to be implemented)

### Templates
Edit the HTML files in `src/` to change the page layouts.

## Deployment

### Local Testing
```bash
cd new_site
bash scripts/serve.sh
```

### Production Deployment
1. Build the website:
   ```bash
   cd new_site
   bash scripts/build.sh
   ```

2. Deploy the `public/` directory to your web server or GitHub Pages.

## Migration from Hugo

The build process automatically:
1. Parses all markdown files from the old Hugo `content/` directory
2. Extracts YAML front matter metadata
3. Converts markdown content to HTML
4. Generates static HTML pages for each content item
5. Creates navigation and content lists

## Future Enhancements

- [ ] Implement actual 3D brain visualization with Three.js
- [ ] Add clickable brain regions with content links
- [ ] Implement Kuramoto model for network synchronization
- [ ] Add search functionality
- [ ] Implement dynamic content loading without page reload
- [ ] Add animations and transitions
- [ ] Implement dark/light mode toggle
- [ ] Add internationalization support

## License

This project is open source and available under the same license as the original Hugo Weissbart website.

## Contributing

Contributions are welcome! Please feel free to submit pull requests or open issues for any bugs or feature requests.

## Support

For questions or issues, please open an issue on the GitHub repository.