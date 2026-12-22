import { PRINTER_WIDTH } from './printer.js?v=1.8.4';

/**
 * Renders the content of the Quill editor to a canvas using html2canvas.
 * @param {HTMLElement} editorElement - The Quill editor's root element (the one containing the content).
 * @param {Object} options - Rendering options.
 * @param {number} options.paddingVertical - Vertical padding in pixels.
 * @param {number} options.paddingHorizontal - Horizontal padding in pixels.
 * @param {'portrait'|'landscape'} [options.orientation='portrait'] - Text plotting orientation.
 * @returns {Promise<{canvas: HTMLCanvasElement, warnings: string[]}>} The generated canvas and any warnings.
 */
export async function renderTextToCanvas(editorElement, options = {}) {
    if (!editorElement) {
        throw new Error("Editor element not found");
    }

    const orientation = options.orientation === 'landscape' ? 'landscape' : 'portrait';
    const paddingVertical = options.paddingVertical || 0;
    const paddingHorizontal = options.paddingHorizontal || 0;
    const warnings = [];

    // Calculate usable width across the thermal paper strip
    const usableWidth = Math.max(1, PRINTER_WIDTH - (paddingHorizontal * 2));

    // Create temporary off-screen container
    const tempContainer = document.createElement('div');
    tempContainer.style.position = 'absolute';
    tempContainer.style.top = '-9999px';
    tempContainer.style.left = '-9999px';
    // White background (looks like paper)
    tempContainer.style.backgroundColor = 'white';
    tempContainer.style.color = 'black';
    tempContainer.style.fontFamily = 'sans-serif';

    // Add ql-editor class for Quill styles
    tempContainer.className = 'ql-editor';

    if (orientation === 'landscape') {
        // Landscape (Banner) Mode:
        // Text flows horizontally without wrapping and is rotated 90° to print lengthwise along the roll.
        tempContainer.style.width = 'max-content';
        tempContainer.style.height = 'auto';
        tempContainer.style.whiteSpace = 'pre';
        tempContainer.style.display = 'inline-block';
        tempContainer.style.padding = '0';
        tempContainer.style.overflow = 'visible';
    } else {
        // Portrait Mode (Default)
        // Standard width constraint
        tempContainer.style.width = `${usableWidth}px`;
        tempContainer.style.height = 'auto';
        tempContainer.style.whiteSpace = 'normal'; // Standard wrapping
        tempContainer.style.overflow = 'visible';
    }

    // Copy content
    const qlEditor = editorElement.querySelector('.ql-editor') || editorElement;
    tempContainer.innerHTML = qlEditor.innerHTML;

    // Append to body to measure and render
    document.body.appendChild(tempContainer);

    try {
        if (typeof window.html2canvas === 'undefined') {
            throw new Error("html2canvas not loaded");
        }

        // Measure content dimensions
        const rect = tempContainer.getBoundingClientRect();
        const contentWidth = Math.max(1, Math.ceil(rect.width));
        const contentHeight = Math.max(1, Math.ceil(rect.height));

        if (orientation === 'landscape' && contentHeight > usableWidth) {
            warnings.push(
                `Landscape text height (${contentHeight}px) exceeds printable roll width (${usableWidth}px) and will be clipped.`
            );
        }

        // Render the content to a temporary canvas
        const sourceCanvas = await window.html2canvas(tempContainer, {
            backgroundColor: '#ffffff', // White background
            scale: 1,
            logging: false,
            width: contentWidth,
            height: contentHeight,
            windowWidth: Math.max(contentWidth + 100, PRINTER_WIDTH),
            windowHeight: Math.max(contentHeight + 100, 600),
            scrollX: 0,
            scrollY: 0
        });

        // Create final canvas
        const finalCanvas = document.createElement('canvas');
        const ctx = finalCanvas.getContext('2d');

        if (orientation === 'landscape') {
            // LANDSCAPE (BANNER) MODE
            // Width is fixed to PRINTER_WIDTH; height is the unrotated text length + vertical padding.
            finalCanvas.width = PRINTER_WIDTH;
            finalCanvas.height = contentWidth + (paddingVertical * 2);

            // Note: setting canvas width/height resets context state, so fillStyle MUST be set after.
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, finalCanvas.width, finalCanvas.height);

            // Center text across the printable paper width when it fits
            const offsetX = contentHeight < usableWidth
                ? paddingHorizontal + Math.floor((usableWidth - contentHeight) / 2)
                : paddingHorizontal;

            ctx.save();
            // Rotate +90° CW so the start of the text prints first at the top of the strip
            ctx.translate(offsetX + contentHeight, paddingVertical);
            ctx.rotate(Math.PI / 2);
            ctx.drawImage(sourceCanvas, 0, 0);
            ctx.restore();
        } else {
            // PORTRAIT MODE
            finalCanvas.width = PRINTER_WIDTH;
            finalCanvas.height = contentHeight + (paddingVertical * 2);

            // Note: setting canvas width/height resets context state, so fillStyle MUST be set after.
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, finalCanvas.width, finalCanvas.height);

            // Draw with horizontal & vertical padding
            ctx.drawImage(sourceCanvas, paddingHorizontal, paddingVertical);
        }

        return { canvas: finalCanvas, warnings };

    } finally {
        document.body.removeChild(tempContainer);
    }
}
