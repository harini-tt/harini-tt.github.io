(() => {
    const show = (button, text) => {
        const note = button.closest('p').querySelector('.note');
        if (text) note.innerHTML = text;
        note.classList.toggle('on', !!text);
        button.classList.toggle('on', !!text);
    };

    const godel = document.querySelector('.godel');
    const lines = [
        "this website can't prove this sentence.",
        "which is exactly why it's true.",
        `<math><mi>T</mi><mo>⊢</mo><mi>G</mi><mo>↔</mo><mo>¬</mo><msub><mi mathvariant="normal">Prov</mi><mi>T</mi></msub>
            <mo stretchy="false">(</mo><mo lspace="0" rspace="0">⌜</mo><mi>G</mi><mo lspace="0" rspace="0">⌝</mo><mo stretchy="false">)</mo></math>`,
        'assuming, of course, that this website is consistent.',
    ];
    let line = 0;
    godel.addEventListener('click', () => {
        show(godel, lines[line]);
        line = (line + 1) % (lines.length + 1);
    });

    const bach = document.querySelector('.bach');
    const audio = new Audio();
    audio.preload = 'none';
    audio.src = 'chaconne.mp3';
    audio.addEventListener('ended', () => show(bach, ''));
    bach.addEventListener('click', () => {
        if (!audio.paused) {
            audio.pause();
            show(bach, '');
            return;
        }
        audio.currentTime = 0;
        show(bach, 'bach, chaconne · isolde menges, 1924');
        audio.play().catch(() => show(bach, ''));
    });
})();
