import { useCallback, useEffect, useState } from 'react';
import { Alert, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Card, EmptyState, Input, SkeletonCard } from '@/components/ui';
import { spacing } from '@/constants/theme';
import { useThemedStyles } from '@/hooks/use-themed-styles';
import { ScreenHeader } from '@/components/screen';
import { b2bService } from '@/services/b2b.service';
import { apiError, withRetry } from '@/services/api';

const text = (value: unknown) => typeof value === 'string' || typeof value === 'number' ? String(value) : value && typeof value === 'object' ? String((value as Record<string, unknown>).nombre || (value as Record<string, unknown>).descripcion || '') : '';
// scoreGeneral/scoreFinal come from the backend as a 0-1 fraction; normalize to a 0-100 display scale.
const score100 = (value: unknown) => { const n = Number(value || 0); return (n > 0 && n <= 1 ? n * 100 : n).toFixed(0); };

export default function Reviews() {
  const params = useLocalSearchParams<{ productId: string; product: string }>();
  const productId = Number(params.productId);
  const styles = useStyles();
  const [products, setProducts] = useState<Record<string, any>[]>([]);
  const [providers, setProviders] = useState<Record<string, any>[]>([]);
  const [selected, setSelected] = useState<Record<string, any> | null>(null);
  const [indicators, setIndicators] = useState<Record<string, any> | null>(null);
  const [comments, setComments] = useState<Record<string, any>[]>([]);
  const [draft, setDraft] = useState(''); const [loading, setLoading] = useState(true); const [submitting, setSubmitting] = useState(false);
  const [commentsLoading, setCommentsLoading] = useState(false); const [reacting, setReacting] = useState<number | null>(null);
  const providerId = Number(selected?.idProveedor || selected?.id);
  const loadProviders = useCallback(async () => {
    try { const result = await b2bService.rfqMatches({ items:[{ idProducto:productId, cantidad:1 }], filtro:{ precioMin:null, precioMax:null, marcas:[], categorias:[] }, prioridad:'BALANCEADO' }); const list=Array.isArray(result) ? result : (result?.proveedores || result?.data || []); const enriched=await Promise.all(list.map(async(provider:any)=>{try{return {...provider,...await b2bService.providerIndicators(Number(provider.idProveedor||provider.id))};}catch{return provider;}})); setProviders(enriched); }
    catch (error) { Alert.alert('No se pudieron cargar proveedores', apiError(error)); }
    finally { setLoading(false); }
  }, [productId]);
  const loadComments = useCallback(async () => { if (!providerId || !productId) return; setCommentsLoading(true); try { setComments(await b2bService.comments(providerId, productId)); } catch { setComments([]); } finally { setCommentsLoading(false); } }, [providerId, productId]);
  useEffect(() => { if (productId) { void loadProviders(); return; } withRetry(() => b2bService.products()).then(setProducts).catch(error => Alert.alert('No se pudo cargar el catálogo', apiError(error))).finally(() => setLoading(false)); }, [loadProviders, productId]);
  useEffect(() => { if (selected) { void loadComments(); b2bService.providerIndicators(Number(selected.idProveedor || selected.id)).then(setIndicators).catch(() => setIndicators(null)); } }, [loadComments, selected]);
  const submit = async () => { if (submitting) return; const comentario=draft.trim(); if (!comentario) return Alert.alert('Escribe una reseña', 'Describe tu experiencia antes de publicarla.'); setSubmitting(true); try { await b2bService.createComment({ idProv:providerId, idProd:productId, comentario }); setDraft(''); await loadComments(); } catch (error) { Alert.alert('No se pudo publicar la reseña', apiError(error)); } finally { setSubmitting(false); } };
  const react = async (comment: any, tipo: 'LIKE' | 'DISLIKE') => {
    if (reacting) return;
    const key = tipo === 'LIKE' ? 'likes' : 'dislikes';
    setReacting(comment.idComentario);
    setComments(current => current.map(c => c.idComentario === comment.idComentario ? { ...c, [key]: (Number(c[key]) || 0) + 1 } : c));
    try { await b2bService.reactComment({ idComentario: comment.idComentario, tipo }); }
    catch (error) {
      setComments(current => current.map(c => c.idComentario === comment.idComentario ? { ...c, [key]: Math.max(0, (Number(c[key]) || 0) - 1) } : c));
      Alert.alert('No se pudo registrar la reacción', apiError(error));
    } finally { setReacting(null); }
  };
  if (loading) return <View style={styles.page}><ScreenHeader title={productId ? 'Proveedores y reseñas' : 'Reseñas por producto'} subtitle={params.product || undefined} /><ScrollView contentContainerStyle={styles.content}>{[1,2,3].map(i => <SkeletonCard key={i} />)}</ScrollView></View>;
  if (!productId) return <View style={styles.page}><ScreenHeader title="Reseñas por producto" /><ScrollView contentContainerStyle={styles.content}><Text style={styles.subtitle}>Selecciona un producto para consultar proveedores, indicadores y comentarios.</Text>{products.slice(0, 30).map((product, index) => <Card key={String(product.idProducto || product.id || index)}><Text style={styles.provider}>{text(product.producto || product.nombre) || 'Producto'}</Text><Text style={styles.meta}>{[text(product.marca), text(product.categoria), text(product.descripcion)].filter(Boolean).join(' · ') || 'Sin descripción disponible'}</Text><Button title="Ver proveedores y reseñas" variant="secondary" onPress={() => router.replace({ pathname:'/reviews', params:{ productId:String(product.idProducto || product.id), product:text(product.producto || product.nombre || 'Producto') } })} /></Card>)}</ScrollView></View>;
  return <View style={styles.page}><ScreenHeader title={selected ? (selected.razonSocial || selected.nombreProveedor || 'Reseñas del proveedor') : 'Proveedores y reseñas'} subtitle={params.product || 'Producto seleccionado'} onBack={selected ? () => setSelected(null) : undefined} /><ScrollView contentContainerStyle={styles.content}>
    {!selected ? <View style={styles.stack}>{providers.length ? providers.map((provider, index) => <Card key={String(provider.idProveedor || provider.id || index)}><Text style={styles.provider}>{provider.razonSocial || provider.nombreProveedor || 'Proveedor'}</Text><Text style={styles.meta}>{provider.categoriaPrincipal || provider.categoria || 'Proveedor B2B'} · Score {score100(provider.scoreGeneral || provider.score)}/100</Text><Button title="Ver proveedor y reseñas" variant="secondary" onPress={() => setSelected(provider)} /></Card>) : <EmptyState title="Sin proveedores asociados" detail="No hay proveedores disponibles para este producto." />}</View> : <View style={styles.stack}>
      <Card><Text style={styles.provider}>{indicators?.razonSocial || selected.razonSocial || selected.nombreProveedor || 'Proveedor'}</Text><Text style={styles.meta}>Satisfacción: {Number(indicators?.satisfaccion ?? selected.satisfaccion ?? 0).toFixed(0)}% · Cumplimiento: {Number(indicators?.cumplimiento ?? selected.cumplimiento ?? 0).toFixed(0)}%</Text><Text style={styles.meta}>Reseñas: {Number(indicators?.totalResenas ?? 0)} · Score: {score100(indicators?.scoreGeneral ?? selected.scoreGeneral ?? selected.score)}/100</Text></Card>
      <Card><Text style={styles.section}>Nueva reseña</Text><Input label="Tu experiencia" multiline value={draft} onChangeText={setDraft} placeholder="Cumplimiento, atención, entrega o soporte" maxLength={420} /><Button title="Publicar reseña" onPress={submit} /></Card>
      <Text style={styles.section}>Comentarios</Text>{commentsLoading ? <>{[1,2,3].map(i => <SkeletonCard key={i} />)}</> : comments.length ? comments.map((comment, index) => <Card key={String(comment.idComentario || index)}><View style={styles.commentHead}><Text style={styles.author}>{comment.nombreUsuario || 'Usuario'}</Text><Text style={styles.sentiment}>{String(comment.tipo || 'RESEÑA')}</Text></View><Text style={styles.comment}>{comment.comentario || 'Sin comentario escrito.'}</Text><Text style={styles.meta}>👍 {comment.likes || 0}   👎 {comment.dislikes || 0}</Text><View style={styles.actions}><Button title="Like" variant="secondary" disabled={reacting === comment.idComentario} onPress={() => void react(comment, 'LIKE')} /><Button title="Dislike" variant="secondary" disabled={reacting === comment.idComentario} onPress={() => void react(comment, 'DISLIKE')} /></View></Card>) : <EmptyState title="Aún no hay reseñas" detail="Sé la primera persona en compartir su experiencia." />}<Button title="Volver a proveedores" variant="secondary" onPress={() => setSelected(null)} />
    </View>}
  </ScrollView></View>;
}
const useStyles = () => useThemedStyles(c => StyleSheet.create({ root:{ flex:1, backgroundColor:c.bg, padding:spacing.md }, page:{ flex:1, backgroundColor:c.bg }, content:{ gap:12, paddingHorizontal:spacing.md, paddingBottom:40 }, stack:{ gap:12 }, title:{ fontSize:25, fontWeight:'800', color:c.text }, subtitle:{ color:c.muted }, provider:{ fontSize:17, fontWeight:'800', color:c.text }, section:{ fontSize:17, fontWeight:'800', color:c.text }, meta:{ color:c.muted }, commentHead:{ flexDirection:'row', justifyContent:'space-between' }, author:{ fontWeight:'800', color:c.text }, sentiment:{ fontSize:11, color:c.accentText }, comment:{ color:c.textSoft, lineHeight:20 }, actions:{ flexDirection:'row', gap:8 } }));
