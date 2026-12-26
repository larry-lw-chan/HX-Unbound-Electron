export default function EndpointPicker({choices = [], onChoose, onClose}) {
  return (
    <div className="endpoint-picker">
      {choices.map(choice => (
        <button key={choice.symbol || choice.label} className="btn" onClick={() => onChoose && onChoose(choice)}>
          {choice.label || choice.name}
        </button>
      ))}
      <button className="btn" onClick={onClose}>Close</button>
    </div>
  );
}
