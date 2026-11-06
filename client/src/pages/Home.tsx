import { useEffect } from "react";

export default function Home() {
  useEffect(() => {
    const query = window.location.search;
    window.location.replace("/dental-x-original.html" + query + window.location.hash);
  }, []);
  return <main style={{ padding: "2rem" }}><p>Открываем DentalAI…</p><a href="/dental-x-original.html">Открыть веб-платформу</a></main>;
}
