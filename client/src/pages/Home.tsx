import { useEffect } from "react";

export default function Home() {
  useEffect(() => {
    const query = window.location.search;
    window.location.replace("/demo/" + query + window.location.hash);
  }, []);
  return <main style={{ padding: "2rem" }}><p>Открываем Carevigate…</p><a href="/demo/">Открыть веб-платформу</a></main>;
}
