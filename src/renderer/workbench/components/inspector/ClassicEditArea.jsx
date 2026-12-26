export default function ClassicEditArea({children, className = ''}) {
  return <div className={('classic-edit ' + className).trim()}>{children}</div>;
}
