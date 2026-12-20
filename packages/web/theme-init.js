
    try {
      document.querySelector('meta[name="color-scheme"]').content = localStorage.getItem('zeltra-color-scheme') ?? 'dark';
    } catch {}
  