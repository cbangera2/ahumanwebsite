export default function Footer() {
  return (
    <footer id="footer" className="text-center text-slate-400 text-xs px-6 pt-6 pb-10">
      © {new Date().getFullYear()} Chirag Bangera • Built with Next.js, R3F, Tailwind •{" "}
      <a
        href="https://github.com/cbangera2"
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-6 items-center rounded-sm px-1 underline-offset-4 hover:text-sky-300 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300"
      >
        GitHub
      </a>
      {" "}•{" "}
      <a
        href="https://www.linkedin.com/in/chirag-bangera24/"
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-6 items-center rounded-sm px-1 underline-offset-4 hover:text-sky-300 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300"
      >
        LinkedIn
      </a>
    </footer>
  );
}
