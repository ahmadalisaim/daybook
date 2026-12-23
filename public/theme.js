try {
  document.documentElement.dataset.theme = localStorage.getItem('daybook-theme') === 'dark' ? 'dark' : 'light';
} catch { document.documentElement.dataset.theme = 'light'; }
