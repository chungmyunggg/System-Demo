export default function Placeholder({ title, description }) {
  return (
    <div>
      <h2 className="text-2xl font-bold text-stone-900">{title}</h2>
      <p className="text-sm text-stone-500 mb-6">{description}</p>

      <div className="bg-white rounded-xl border border-stone-200 p-12 text-center">
        <p className="text-stone-400">This section isn't built yet.</p>
      </div>
    </div>
  );
}