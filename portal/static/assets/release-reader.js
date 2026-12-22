// Preserve the canonical version URL in the HTML for non-script readers.
// Enhance the actual link, not just clicks, so opening another tab also works.
for (const row of document.querySelectorAll('.release-index li[data-reader]')) {
  row.querySelector('a').href = row.dataset.reader;
}
