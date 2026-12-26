export default function BlockControls({params = [], valueOf = () => undefined, textOf = () => '', children}) {
  return (
    <div className="controls">
      {params.map(param => (
        <div className="ctl" data-id={param.id} key={param.id}>
          <div className="nm">{param.name}</div>
          <div className="val">{textOf(param, valueOf(param.id))}</div>
        </div>
      ))}
      {children}
    </div>
  );
}
