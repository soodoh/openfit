// A test file that fails to import (the red step of TDD) makes Vite show its
// error overlay, which takes the clicks of other files' tests until they time
// out. The failing file still reports its own error.
const style = document.createElement("style");
style.textContent = "vite-error-overlay { display: none !important; }";
document.head.append(style);
