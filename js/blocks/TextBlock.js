import { BaseBlock } from './BaseBlock.js?v=1.8.3';
import { renderTextToCanvas } from '../textRenderer.js?v=1.8.3';
import { logger } from '../logger.js?v=1.8.3';

export class TextBlock extends BaseBlock {
    constructor(manager) {
        super(manager, 'text');

        this.orientation = 'portrait';

        // Landscape indicator badge (shown only when in landscape mode)
        this.landscapeBadge = document.createElement('div');
        this.landscapeBadge.className = 'landscape-badge';
        this.landscapeBadge.textContent = '↔ Landscape Banner (prints lengthwise along roll)';
        this.landscapeBadge.style.display = 'none';

        // Preview canvas for landscape mode when global preview is active
        this.landscapePreviewCanvas = document.createElement('canvas');
        this.landscapePreviewCanvas.className = 'text-landscape-preview';
        this.landscapePreviewCanvas.style.display = 'none';

        // Editor container
        this.editorContainer = document.createElement('div');
        this.editorContainer.className = 'text-block-editor';
        // Unique ID for Quill
        this.editorContainer.id = `editor-${this.id}`;

        this.content.appendChild(this.landscapeBadge);
        this.content.appendChild(this.editorContainer);
        this.content.appendChild(this.landscapePreviewCanvas);

        // Initialize Quill after a brief delay to ensure DOM insertion (or handle it in render)
        // Actually, Quill needs the element to be in DOM or at least created.
        setTimeout(() => this.initQuill(), 0);
    }

    initQuill() {
        // Register Size attributor if not already (it's global, so maybe check)
        // We assume main.js or similar did the global registry or we do it safely here.
        const Size = Quill.import('attributors/style/size');
        if (Size.whitelist !== null) {
             Size.whitelist = null;
             Quill.register(Size, true);
        }

        this.quill = new Quill(this.editorContainer, {
            theme: 'snow',
            modules: {
                toolbar: [
                    ['bold', 'italic', 'underline', 'strike'],
                    [{ 'align': [] }],
                    [{ 'header': [1, 2, false] }],
                    [{ 'list': 'ordered'}, { 'list': 'bullet' }],
                    [{ 'size': ['10px', '12px', '14px', '16px', '18px', '24px', '32px'] }],
                    ['clean']
                ]
            },
            placeholder: 'Type something...'
        });

        // UX: Auto-focus if it's a new block? Maybe.

        // Add Custom Font Size Input & Orientation Toggle
        this._addCustomFontSizeInput();
        this._addOrientationToggle();
    }

    _addOrientationToggle() {
        const toolbar = this.quill.getModule('toolbar');
        if (!toolbar || !toolbar.container) return;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ql-orientation-toggle';
        btn.textContent = '↕ Portrait';
        btn.title = 'Toggle Portrait / Landscape (Banner) orientation';
        btn.setAttribute('aria-label', 'Toggle Portrait or Landscape orientation');
        btn.setAttribute('aria-pressed', 'false');

        btn.addEventListener('click', (e) => {
            e.preventDefault();
            this.setOrientation(this.orientation === 'portrait' ? 'landscape' : 'portrait');
        });

        this.orientationBtn = btn;

        const formatGroup = document.createElement('span');
        formatGroup.className = 'ql-formats';
        formatGroup.appendChild(btn);
        toolbar.container.appendChild(formatGroup);
    }

    setOrientation(orientation) {
        this.orientation = orientation === 'landscape' ? 'landscape' : 'portrait';
        const isLandscape = this.orientation === 'landscape';

        this.editorContainer.classList.toggle('landscape-mode', isLandscape);
        this.landscapeBadge.style.display = isLandscape ? 'block' : 'none';

        if (this.orientationBtn) {
            this.orientationBtn.textContent = isLandscape ? '↔ Landscape' : '↕ Portrait';
            this.orientationBtn.classList.toggle('active', isLandscape);
            this.orientationBtn.setAttribute('aria-pressed', String(isLandscape));
        }
    }

    _addCustomFontSizeInput() {
        const toolbar = this.quill.getModule('toolbar');
        const sizePicker = toolbar.container.querySelector('.ql-size');

        if (sizePicker) {
            // Create Input
            const input = document.createElement('input');
            input.type = 'number';
            input.className = 'ql-custom-size';
            input.placeholder = 'px';
            input.min = 8;
            input.max = 200;
            input.title = 'Custom Font Size';

            // Style it to fit in toolbar
            input.style.width = '40px';
            input.style.marginLeft = '4px';
            input.style.padding = '2px';
            input.style.border = '1px solid #ccc';
            input.style.borderRadius = '3px';
            input.style.fontSize = '12px';

            // Handle Change
            input.addEventListener('change', (e) => {
                const val = parseInt(e.target.value);
                if (val > 0) {
                    this.quill.format('size', `${val}px`);
                }
            });

            // Handle Selection Change to update input
            this.quill.on('selection-change', (range) => {
                if (range) {
                    const format = this.quill.getFormat(range);
                    if (format.size && format.size.endsWith('px')) {
                        input.value = parseInt(format.size);
                    } else {
                        input.value = '';
                    }
                }
            });

            // Insert after the picker
            sizePicker.parentNode.insertBefore(input, sizePicker.nextSibling);
        }
    }

    async onPreviewMode(active) {
        if (!this.quill) return;
        if (active) {
            this.quill.disable();
            if (this.orientation === 'landscape') {
                try {
                    const paddingVerticalInput = document.getElementById('paddingVertical');
                    const paddingHorizontalInput = document.getElementById('paddingHorizontal');
                    const paddingVertical = paddingVerticalInput ? parseInt(paddingVerticalInput.value, 10) || 0 : 0;
                    const paddingHorizontal = paddingHorizontalInput ? parseInt(paddingHorizontalInput.value, 10) || 0 : 0;

                    const rendered = await this.renderCanvas({ paddingVertical, paddingHorizontal });
                    if (rendered) {
                        this.landscapePreviewCanvas.width = rendered.width;
                        this.landscapePreviewCanvas.height = rendered.height;
                        const ctx = this.landscapePreviewCanvas.getContext('2d');
                        ctx.drawImage(rendered, 0, 0);
                        this.editorContainer.style.display = 'none';
                        this.landscapePreviewCanvas.style.display = 'block';
                    }
                } catch (err) {
                    logger.warn('Failed to render landscape preview', { error: err.message });
                }
            }
        } else {
            this.quill.enable();
            this.landscapePreviewCanvas.style.display = 'none';
            this.editorContainer.style.display = '';
        }
    }

    async renderCanvas(options = {}) {
        // Assuming 8 dots/mm (203dpi) is the standard for these printers.
        const paddingVertical = (options.paddingVertical || 0) * 8;
        const paddingHorizontal = (options.paddingHorizontal || 0) * 8;

        const result = await renderTextToCanvas(this.editorContainer, {
            paddingVertical: paddingVertical,
            paddingHorizontal: paddingHorizontal,
            orientation: this.orientation
        });

        if (result.warnings && result.warnings.length > 0) {
            result.warnings.forEach(w => logger.warn(w));
        }

        return result.canvas || result;
    }
}
