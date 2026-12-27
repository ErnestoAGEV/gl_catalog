// En oferta: el precio vigente (ya con promociones aplicadas) es menor al de antes
export const isOnSale = (p) => Number(p.originalPrice) > Number(p.price)
