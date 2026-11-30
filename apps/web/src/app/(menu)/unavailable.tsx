export default function Unavailable({ title, message }: { title: string; message: string }) {
  return (
    <main className="mb-unavailable">
      <div>
        <span style={{ fontSize: 44 }} aria-hidden="true">🍽️</span>
        <h1>{title}</h1>
        <p>{message}</p>
      </div>
    </main>
  )
}
