/** İşlem sürerken üstte akan ince çubuk. Ekranı kilitlemez, dokunuşlar sıraya girer. */
export default function SaleOverlayLoader({ open }) {
  return <div className="busy" role="status" data-on={open || undefined}><i aria-hidden />{open && <span className="vh">Lütfen bekleyin</span>}</div>;
}
