import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Clipboard from 'expo-clipboard';
import * as MailComposer from 'expo-mail-composer';
import { formatDateTime, formatMoney, formatPercent, parsePrice } from './src/format';
import {
  buildReportText,
  buildSummary,
  consumptionSubtotal,
  cutLines,
  DEFAULT_TIP_PERCENT,
  formatTipPercent,
  parseEmails,
  TIP_PERCENT_OPTIONS,
} from './src/report';
import {
  CatalogSuggestion,
  findCatalogProduct,
  normalizeDisplayName,
  renameCatalogProduct,
  renameEstablishmentPrices,
  searchCatalog,
  sortedCatalog,
  suggestedPrice,
  upsertCatalogProduct,
} from './src/catalog';
import { loadState, saveState } from './src/storage';
import { AppState, CatalogProduct, Consumption, emptyState, newId } from './src/types';

type ModalKind =
  | 'none'
  | 'tip'
  | 'summary'
  | 'reset'
  | 'email'
  | 'editEstablishment'
  | 'editPerson'
  | 'editConsumption'
  | 'catalog';

export default function App() {
  const [state, setState] = useState<AppState>(emptyState);
  const [loaded, setLoaded] = useState(false);
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalKind>('none');
  const [notice, setNotice] = useState('');
  const [establishmentInput, setEstablishmentInput] = useState('');
  const [personNameInput, setPersonNameInput] = useState('');
  const [productInput, setProductInput] = useState('');
  const [priceInput, setPriceInput] = useState('');
  const [quantityInput, setQuantityInput] = useState(1);
  const [editText, setEditText] = useState('');
  const [editProduct, setEditProduct] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editQuantity, setEditQuantity] = useState(1);
  const [editingConsumptionId, setEditingConsumptionId] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState('');
  const [emailError, setEmailError] = useState('');
  const [resetPeople, setResetPeople] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [editingCatalogId, setEditingCatalogId] = useState<string | null>(null);
  const [catalogNameInput, setCatalogNameInput] = useState('');
  // Elección de propina del reporte: se pregunta en un popup cada vez que se
  // solicita el reporte y se recuerda durante la sesión.
  const [includeTip, setIncludeTip] = useState(true);
  const [tipPercent, setTipPercent] = useState<number>(DEFAULT_TIP_PERCENT);
  const [customTipInput, setCustomTipInput] = useState('');
  const [tipError, setTipError] = useState('');
  const [pendingReport, setPendingReport] = useState<'summary' | 'email' | 'reset'>(
    'summary',
  );
  const firstSave = useRef(true);

  useEffect(() => {
    loadState().then((s) => {
      setState(s);
      setEmailInput(s.lastEmail);
      setLoaded(true);
    });
  }, []);

  useEffect(() => {
    if (!loaded) return;
    if (firstSave.current) {
      firstSave.current = false;
      return;
    }
    saveState(state);
  }, [state, loaded]);

  const effectiveTipPercent = includeTip ? tipPercent : 0;
  const summary = useMemo(
    () => buildSummary(state, effectiveTipPercent),
    [state, effectiveTipPercent],
  );
  const selected = state.people.find((p) => p.id === selectedPersonId) ?? null;
  const selectedItems = selected
    ? state.consumptions
        .filter((c) => c.personId === selected.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    : [];
  const maxTotal = Math.max(0, ...summary.people.map((p) => p.total));

  function flash(message: string) {
    setNotice(message);
    setTimeout(() => setNotice(''), 3000);
  }

  function openAccount() {
    const name = establishmentInput.trim();
    if (!name) {
      Alert.alert('Falta el establecimiento', 'Escribe el nombre del establecimiento.');
      return;
    }
    setState((s) => ({
      ...s,
      account: { establishment: name, createdAt: new Date().toISOString() },
    }));
    setEstablishmentInput('');
  }

  function saveEstablishment() {
    const name = editText.trim();
    if (!name) return;
    setState((s) =>
      s.account
        ? {
            ...s,
            account: { ...s.account, establishment: name },
            catalog: renameEstablishmentPrices(
              s.catalog,
              s.account.establishment,
              name,
            ),
          }
        : s,
    );
    setModal('none');
  }

  function addPerson() {
    const name = personNameInput.trim();
    if (!name) return;
    setState((s) => ({
      ...s,
      people: [...s.people, { id: newId(), name, createdAt: new Date().toISOString() }],
    }));
    setPersonNameInput('');
  }

  function savePersonName() {
    const name = editText.trim();
    if (!name || !selected) return;
    setState((s) => ({
      ...s,
      people: s.people.map((p) => (p.id === selected.id ? { ...p, name } : p)),
    }));
    setModal('none');
  }

  function liquidatePerson() {
    if (!selected) return;
    Alert.alert(
      'Liquidar cuenta',
      `¿Dejar en cero la cuenta de ${selected.name}? Se borran sus consumos registrados.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Liquidar',
          style: 'destructive',
          onPress: () =>
            setState((s) => ({
              ...s,
              consumptions: s.consumptions.filter((c) => c.personId !== selected.id),
            })),
        },
      ],
    );
  }

  function deletePerson() {
    if (!selected) return;
    Alert.alert('Eliminar persona', `¿Eliminar a ${selected.name} y sus consumos?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: () => {
          setState((s) => ({
            ...s,
            people: s.people.filter((p) => p.id !== selected.id),
            consumptions: s.consumptions.filter((c) => c.personId !== selected.id),
          }));
          setSelectedPersonId(null);
        },
      },
    ]);
  }

  function addConsumption() {
    if (!selected) return;
    const typed = normalizeDisplayName(productInput);
    const price = parsePrice(priceInput);
    if (!typed || price === null) {
      Alert.alert('Datos incompletos', 'Escribe el producto y un precio válido.');
      return;
    }
    // Si el producto ya está en el catálogo se usa su nombre registrado;
    // si es nuevo, queda registrado en el historial con este precio.
    const product = findCatalogProduct(state.catalog, typed)?.name ?? typed;
    const now = new Date().toISOString();
    const item: Consumption = {
      id: newId(),
      personId: selected.id,
      product,
      unitPrice: price,
      quantity: Math.max(1, quantityInput),
      createdAt: now,
    };
    setState((s) => ({
      ...s,
      consumptions: [...s.consumptions, item],
      catalog: upsertCatalogProduct(s.catalog, {
        name: product,
        price,
        establishment: s.account?.establishment,
        now,
      }),
    }));
    setProductInput('');
    setPriceInput('');
    setQuantityInput(1);
  }

  function changeQuantity(id: string, delta: number) {
    setState((s) => ({
      ...s,
      consumptions: s.consumptions.map((c) =>
        c.id === id ? { ...c, quantity: Math.max(1, c.quantity + delta) } : c,
      ),
    }));
  }

  function startEditConsumption(c: Consumption) {
    setEditingConsumptionId(c.id);
    setEditProduct(c.product);
    setEditPrice(String(c.unitPrice));
    setEditQuantity(c.quantity);
    setModal('editConsumption');
  }

  function saveConsumption() {
    const typed = normalizeDisplayName(editProduct);
    const price = parsePrice(editPrice);
    if (!typed || price === null || !editingConsumptionId) {
      Alert.alert('Datos incompletos', 'Escribe el producto y un precio válido.');
      return;
    }
    const product = findCatalogProduct(state.catalog, typed)?.name ?? typed;
    const now = new Date().toISOString();
    setState((s) => ({
      ...s,
      consumptions: s.consumptions.map((c) =>
        c.id === editingConsumptionId
          ? { ...c, product, unitPrice: price, quantity: Math.max(1, editQuantity) }
          : c,
      ),
      catalog: upsertCatalogProduct(s.catalog, {
        name: product,
        price,
        establishment: s.account?.establishment,
        now,
      }),
    }));
    setModal('none');
  }

  function startEditCatalogProduct(product: CatalogProduct) {
    setEditingCatalogId(product.id);
    setCatalogNameInput(product.name);
  }

  function saveCatalogProductName() {
    const name = normalizeDisplayName(catalogNameInput);
    if (!name || !editingCatalogId) {
      Alert.alert('Nombre vacío', 'Escribe un nombre para el producto.');
      return;
    }
    setState((s) => {
      const renamed = renameCatalogProduct(
        s.catalog,
        s.consumptions,
        editingCatalogId,
        name,
      );
      return { ...s, catalog: renamed.catalog, consumptions: renamed.consumptions };
    });
    setEditingCatalogId(null);
    setCatalogNameInput('');
    flash('Catálogo actualizado.');
  }

  function deleteConsumption(c: Consumption) {
    Alert.alert('Borrar consumo', `¿Borrar «${c.product}»?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Borrar',
        style: 'destructive',
        onPress: () =>
          setState((s) => ({
            ...s,
            consumptions: s.consumptions.filter((x) => x.id !== c.id),
          })),
      },
    ]);
  }

  /** Antes de mostrar cualquier reporte/corte se pregunta por la propina. */
  function requestReport(destination: 'summary' | 'email' | 'reset') {
    setPendingReport(destination);
    setTipError('');
    setModal('tip');
  }

  function selectTipOption(percent: number) {
    setIncludeTip(true);
    setTipPercent(percent);
    setCustomTipInput('');
    setTipError('');
  }

  function onCustomTipChange(text: string) {
    setCustomTipInput(text);
    const value = Number(text.trim().replace(',', '.'));
    if (text.trim() && Number.isFinite(value) && value > 0 && value <= 100) {
      setTipPercent(Math.round(value * 100) / 100);
      setTipError('');
    }
  }

  function confirmTip() {
    if (includeTip) {
      const custom = customTipInput.trim();
      if (custom) {
        const value = Number(custom.replace(',', '.'));
        if (!Number.isFinite(value) || value <= 0 || value > 100) {
          setTipError('Escribe un porcentaje válido, mayor que 0 y hasta 100.');
          return;
        }
        setTipPercent(Math.round(value * 100) / 100);
      }
      if (!(tipPercent > 0 && tipPercent <= 100)) {
        setTipError('Elige un porcentaje de propina válido.');
        return;
      }
    }
    setTipError('');
    setModal(pendingReport);
  }

  async function copySummary() {
    await Clipboard.setStringAsync(buildReportText(state, effectiveTipPercent));
    flash('Resumen copiado.');
  }

  async function exportByEmail() {
    const { emails, valid } = parseEmails(emailInput);
    if (!valid) {
      setEmailError('Revisa el formato del correo (puedes separar varios con coma).');
      return;
    }
    setEmailError('');
    setState((s) => ({ ...s, lastEmail: emailInput.trim() }));
    const subject = state.account
      ? `Reporte de consumos — ${state.account.establishment}`
      : 'Reporte de consumos';
    const body = buildReportText(state, effectiveTipPercent);
    setModal('none');
    try {
      const available = await MailComposer.isAvailableAsync();
      if (available) {
        await MailComposer.composeAsync({ recipients: emails, subject, body });
        return;
      }
      throw new Error('mail-composer no disponible');
    } catch {
      const url = `mailto:${emails.join(',')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      await Linking.openURL(url);
    }
  }

  function confirmReset() {
    if (resetPeople) {
      // El catálogo sobrevive al reseteo y al cierre de la cuenta.
      setState((s) => ({ ...emptyState, lastEmail: s.lastEmail, catalog: s.catalog }));
      setSelectedPersonId(null);
    } else {
      setState((s) => ({ ...s, consumptions: [] }));
    }
    setResetPeople(false);
    setModal('none');
    flash('Cuentas reseteadas.');
  }

  const catalogVisible = catalogSearch.trim()
    ? searchCatalog(
        state.catalog,
        catalogSearch,
        state.account?.establishment,
        Math.max(1, state.catalog.length),
      ).map((suggestion) => suggestion.product)
    : sortedCatalog(state.catalog);

  const catalogModal = (
    <Modal
      visible={modal === 'catalog'}
      animationType="slide"
      onRequestClose={() => setModal('none')}
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Catálogo de productos</Text>
        <Text style={styles.hint}>
          Los productos se registran aquí conforme se agregan a una cuenta. El
          precio mostrado es el último usado y solo funciona como sugerencia
          editable, porque cada establecimiento maneja sus propios precios.
        </Text>
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        <TextInput
          style={styles.input}
          value={catalogSearch}
          onChangeText={setCatalogSearch}
          placeholder="Buscar en el catálogo"
          autoCapitalize="none"
        />
        {state.catalog.length === 0 ? (
          <Text style={styles.hint}>
            Todavía no hay productos en el catálogo. Se irán registrando al
            agregar consumos a una cuenta.
          </Text>
        ) : catalogVisible.length === 0 ? (
          <Text style={styles.hint}>Sin coincidencias para esa búsqueda.</Text>
        ) : (
          catalogVisible.map((product) => {
            const herePrice = state.account
              ? suggestedPrice(product, state.account.establishment)
              : null;
            const editing = editingCatalogId === product.id;
            return (
              <View key={product.id} style={styles.card}>
                {editing ? (
                  <>
                    <Text style={styles.label}>Nombre del producto</Text>
                    <TextInput
                      style={styles.input}
                      value={catalogNameInput}
                      onChangeText={setCatalogNameInput}
                      autoCapitalize="words"
                      selectTextOnFocus
                    />
                    <Text style={styles.hint}>
                      Al guardar se actualizan también los consumos ya
                      registrados con el nombre anterior. Si el nuevo nombre ya
                      existe en el catálogo, ambos se fusionan.
                    </Text>
                    <View style={styles.buttonRow}>
                      <Pressable
                        style={styles.primaryButton}
                        onPress={saveCatalogProductName}
                      >
                        <Text style={styles.primaryButtonText}>Guardar</Text>
                      </Pressable>
                      <Pressable
                        style={styles.secondaryButton}
                        onPress={() => setEditingCatalogId(null)}
                      >
                        <Text>Cancelar</Text>
                      </Pressable>
                    </View>
                  </>
                ) : (
                  <>
                    <View style={styles.rowBetween}>
                      <Text style={styles.cardTitle}>{product.name}</Text>
                      <Pressable onPress={() => startEditCatalogProduct(product)}>
                        <Text style={styles.link}>Editar nombre</Text>
                      </Pressable>
                    </View>
                    <Text style={styles.hint}>
                      Último precio:{' '}
                      {product.lastPrice !== null
                        ? formatMoney(product.lastPrice)
                        : 'sin precio registrado'}
                      {state.account && herePrice !== null
                        ? ` · En ${state.account.establishment}: ${formatMoney(herePrice)}`
                        : ''}
                    </Text>
                  </>
                )}
              </View>
            );
          })
        )}
        <Pressable style={styles.primaryButton} onPress={() => setModal('none')}>
          <Text style={styles.primaryButtonText}>Cerrar</Text>
        </Pressable>
      </ScrollView>
    </Modal>
  );

  if (!loaded) {
    return (
      <View style={styles.center}>
        <Text>Cargando…</Text>
        <StatusBar style="auto" />
      </View>
    );
  }

  if (!state.account) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>Seguimiento de consumo</Text>
        <Text style={styles.subtitle}>Abrir una cuenta</Text>
        <Text style={styles.label}>Nombre del establecimiento</Text>
        <TextInput
          style={styles.input}
          value={establishmentInput}
          onChangeText={setEstablishmentInput}
          placeholder="Ej. Bar La Esquina"
          autoCapitalize="words"
        />
        <Text style={styles.hint}>La fecha se agrega automáticamente al crear la cuenta.</Text>
        <Pressable style={styles.primaryButton} onPress={openAccount}>
          <Text style={styles.primaryButtonText}>Abrir cuenta</Text>
        </Pressable>
        <Pressable style={styles.secondaryButton} onPress={() => setModal('catalog')}>
          <Text>Catálogo de productos</Text>
        </Pressable>
        {catalogModal}
        <StatusBar style="auto" />
      </View>
    );
  }

  const account = state.account;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>{account.establishment}</Text>
        <Text style={styles.hint}>Cuenta creada el {formatDateTime(account.createdAt)}</Text>
        <Pressable
          onPress={() => {
            setEditText(account.establishment);
            setModal('editEstablishment');
          }}
        >
          <Text style={styles.link}>Editar establecimiento</Text>
        </Pressable>
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}

        {!selected ? (
          <>
            <Text style={styles.grandTotal}>
              Total general: {formatMoney(summary.grandTotal)}
            </Text>
            <View style={styles.buttonRow}>
              <Pressable
                style={styles.secondaryButton}
                onPress={() => requestReport('summary')}
              >
                <Text>Resumen por persona</Text>
              </Pressable>
              <Pressable
                style={styles.secondaryButton}
                onPress={() => requestReport('email')}
              >
                <Text>Exportar por correo</Text>
              </Pressable>
              <Pressable
                style={styles.secondaryButton}
                onPress={() => setModal('catalog')}
              >
                <Text>Catálogo de productos</Text>
              </Pressable>
              <Pressable
                style={styles.dangerButton}
                onPress={() => requestReport('reset')}
              >
                <Text style={styles.dangerText}>Resetear cuentas</Text>
              </Pressable>
            </View>

            <Text style={styles.section}>Agregar persona</Text>
            <View style={styles.row}>
              <TextInput
                style={[styles.input, styles.flex]}
                value={personNameInput}
                onChangeText={setPersonNameInput}
                placeholder="Nombre de la persona"
                autoCapitalize="words"
              />
              <Pressable style={styles.primaryButton} onPress={addPerson}>
                <Text style={styles.primaryButtonText}>Agregar</Text>
              </Pressable>
            </View>

            <Text style={styles.section}>Personas</Text>
            {summary.people.length === 0 ? (
              <Text style={styles.hint}>Todavía no hay personas registradas.</Text>
            ) : (
              summary.people.map((p) => (
                <Pressable
                  key={p.person.id}
                  style={styles.card}
                  onPress={() => setSelectedPersonId(p.person.id)}
                >
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>{p.person.name}</Text>
                    <Text style={styles.cardTitle}>{formatMoney(p.total)}</Text>
                  </View>
                  <View style={styles.barTrack}>
                    <View
                      style={[
                        styles.barFill,
                        { width: `${maxTotal > 0 ? (p.total / maxTotal) * 100 : 0}%` },
                      ]}
                    />
                  </View>
                </Pressable>
              ))
            )}
          </>
        ) : (
          <>
            <Pressable onPress={() => setSelectedPersonId(null)}>
              <Text style={styles.link}>‹ Volver a la lista</Text>
            </Pressable>
            <Text style={styles.section}>{selected.name}</Text>
            <Text style={styles.grandTotal}>
              Total:{' '}
              {formatMoney(
                summary.people.find((p) => p.person.id === selected.id)?.total ?? 0,
              )}
            </Text>
            <View style={styles.buttonRow}>
              <Pressable
                style={styles.secondaryButton}
                onPress={() => {
                  setEditText(selected.name);
                  setModal('editPerson');
                }}
              >
                <Text>Cambiar nombre</Text>
              </Pressable>
              <Pressable style={styles.secondaryButton} onPress={liquidatePerson}>
                <Text>Liquidar cuenta</Text>
              </Pressable>
              <Pressable style={styles.dangerButton} onPress={deletePerson}>
                <Text style={styles.dangerText}>Eliminar persona</Text>
              </Pressable>
            </View>

            <Text style={styles.section}>Agregar consumo</Text>
            <ProductAutocomplete
              value={productInput}
              onChangeText={setProductInput}
              placeholder="Producto"
              suggestions={searchCatalog(
                state.catalog,
                productInput,
                account.establishment,
              )}
              onSelect={(suggestion) => {
                setProductInput(suggestion.product.name);
                if (suggestion.price !== null) {
                  setPriceInput(String(suggestion.price));
                }
              }}
            />
            <View style={styles.row}>
              <TextInput
                style={[styles.input, styles.flex]}
                value={priceInput}
                onChangeText={setPriceInput}
                placeholder="Precio por unidad ($)"
                keyboardType="decimal-pad"
              />
              <Stepper value={quantityInput} onChange={setQuantityInput} />
            </View>
            <Pressable style={styles.primaryButton} onPress={addConsumption}>
              <Text style={styles.primaryButtonText}>Agregar consumo</Text>
            </Pressable>

            <Text style={styles.section}>Historial</Text>
            {selectedItems.length === 0 ? (
              <Text style={styles.hint}>Sin consumos registrados.</Text>
            ) : (
              selectedItems.map((c) => (
                <View key={c.id} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>{c.product}</Text>
                    <Text style={styles.cardTitle}>
                      {formatMoney(consumptionSubtotal(c))}
                    </Text>
                  </View>
                  <Text style={styles.hint}>
                    {formatMoney(c.unitPrice)} por unidad · {formatDateTime(c.createdAt)}
                  </Text>
                  <View style={styles.rowBetween}>
                    <Stepper
                      value={c.quantity}
                      onChange={(q) => changeQuantity(c.id, q - c.quantity)}
                    />
                    <View style={styles.row}>
                      <Pressable onPress={() => startEditConsumption(c)}>
                        <Text style={styles.link}>Editar</Text>
                      </Pressable>
                      <Pressable onPress={() => deleteConsumption(c)}>
                        <Text style={styles.dangerText}>Borrar</Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              ))
            )}
          </>
        )}
      </ScrollView>

      <Modal
        visible={modal === 'tip'}
        animationType="fade"
        transparent
        onRequestClose={() => setModal('none')}
      >
        <View style={styles.overlay}>
          <View style={styles.popupCard}>
            <Text style={styles.subtitle}>¿Quieres agregar propina?</Text>
            <Text style={styles.hint}>
              Se aplicará al reporte de consumo que vas a solicitar.
            </Text>
            <View style={styles.chipRow}>
              <Pressable
                style={[styles.chip, includeTip && styles.chipSelected]}
                onPress={() => setIncludeTip(true)}
                accessibilityRole="button"
                accessibilityState={{ selected: includeTip }}
              >
                <Text style={[styles.chipText, includeTip && styles.chipTextSelected]}>
                  Sí
                </Text>
              </Pressable>
              <Pressable
                style={[styles.chip, !includeTip && styles.chipSelected]}
                onPress={() => setIncludeTip(false)}
                accessibilityRole="button"
                accessibilityState={{ selected: !includeTip }}
              >
                <Text style={[styles.chipText, !includeTip && styles.chipTextSelected]}>
                  No
                </Text>
              </Pressable>
            </View>

            {includeTip ? (
              <>
                <Text style={styles.label}>Porcentaje de propina</Text>
                <View style={styles.chipRow}>
                  {TIP_PERCENT_OPTIONS.map((percent) => {
                    const selected = !customTipInput && tipPercent === percent;
                    return (
                      <Pressable
                        key={percent}
                        style={[styles.chip, selected && styles.chipSelected]}
                        onPress={() => selectTipOption(percent)}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                      >
                        <Text
                          style={[styles.chipText, selected && styles.chipTextSelected]}
                        >
                          {percent}%
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={styles.label}>Otro porcentaje</Text>
                <View style={styles.row}>
                  <TextInput
                    style={[styles.input, styles.flex]}
                    value={customTipInput}
                    onChangeText={onCustomTipChange}
                    placeholder="Ej. 12.5"
                    keyboardType="decimal-pad"
                  />
                  <Text style={styles.cardTitle}>%</Text>
                </View>
                {tipError ? <Text style={styles.dangerText}>{tipError}</Text> : null}
                <Text style={styles.hint}>
                  Propina estimada ({formatTipPercent(tipPercent)} de{' '}
                  {formatMoney(summary.grandTotal)}): {formatMoney(summary.suggestedTip)}
                </Text>
              </>
            ) : (
              <Text style={styles.hint}>
                El reporte se generará sin propina: el total será{' '}
                {formatMoney(summary.grandTotal)}.
              </Text>
            )}

            <View style={styles.buttonRow}>
              <Pressable style={styles.primaryButton} onPress={confirmTip}>
                <Text style={styles.primaryButtonText}>Continuar</Text>
              </Pressable>
              <Pressable style={styles.secondaryButton} onPress={() => setModal('none')}>
                <Text>Cancelar</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={modal === 'summary'}
        animationType="slide"
        onRequestClose={() => setModal('none')}
      >
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.title}>Resumen por persona</Text>
          <Text style={styles.hint}>
            {account.establishment} · {formatDateTime(account.createdAt)}
          </Text>
          {summary.people.map((p) => (
            <View key={p.person.id} style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>{p.person.name}</Text>
                <Text style={styles.cardTitle}>{formatMoney(p.total)}</Text>
              </View>
              {p.items.map((item) => (
                <Text key={item.id} style={styles.hint}>
                  {item.product} x{item.quantity} a {formatMoney(item.unitPrice)} ={' '}
                  {formatMoney(consumptionSubtotal(item))}
                </Text>
              ))}
              <Text>Proporción del total: {formatPercent(p.proportion)}</Text>
              {effectiveTipPercent > 0 ? (
                <>
                  <Text>
                    Propina proporcional ({formatTipPercent(effectiveTipPercent)}):{' '}
                    {formatMoney(p.tip)}
                  </Text>
                  <Text>Total con propina: {formatMoney(p.totalWithTip)}</Text>
                </>
              ) : null}
            </View>
          ))}
          <Text style={styles.section}>Corte</Text>
          {cutLines(summary).map((line) => (
            <Text key={line}>{line}</Text>
          ))}
          <View style={styles.buttonRow}>
            <Pressable style={styles.secondaryButton} onPress={copySummary}>
              <Text>Copiar resumen</Text>
            </Pressable>
            <Pressable style={styles.secondaryButton} onPress={() => setModal('email')}>
              <Text>Exportar por correo</Text>
            </Pressable>
            <Pressable style={styles.primaryButton} onPress={() => setModal('none')}>
              <Text style={styles.primaryButtonText}>Cerrar</Text>
            </Pressable>
          </View>
        </ScrollView>
      </Modal>

      <Modal
        visible={modal === 'email'}
        animationType="slide"
        onRequestClose={() => setModal('none')}
      >
        <View style={styles.content}>
          <Text style={styles.title}>Exportar por correo</Text>
          <Text style={styles.label}>Destinatario(s) (opcional, separados por coma)</Text>
          <TextInput
            style={styles.input}
            value={emailInput}
            onChangeText={setEmailInput}
            placeholder="correo@ejemplo.com"
            keyboardType="email-address"
            autoCapitalize="none"
          />
          {emailError ? <Text style={styles.dangerText}>{emailError}</Text> : null}
          <Text style={styles.hint}>
            Se abrirá tu app de correo con el reporte completo ya escrito.
          </Text>
          <View style={styles.buttonRow}>
            <Pressable style={styles.primaryButton} onPress={exportByEmail}>
              <Text style={styles.primaryButtonText}>Abrir correo</Text>
            </Pressable>
            <Pressable style={styles.secondaryButton} onPress={() => setModal('none')}>
              <Text>Cancelar</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal
        visible={modal === 'reset'}
        animationType="slide"
        onRequestClose={() => setModal('none')}
      >
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.title}>Resetear cuentas</Text>
          <Text>
            Se borrarán los consumos por un total de {formatMoney(summary.grandTotal)}.
          </Text>
          <Text style={styles.section}>Corte</Text>
          {cutLines(summary).map((line) => (
            <Text key={line}>{line}</Text>
          ))}
          <Pressable style={styles.checkRow} onPress={() => setResetPeople((v) => !v)}>
            <Text style={styles.checkbox}>{resetPeople ? '☑' : '☐'}</Text>
            <Text style={styles.flex}>
              Reiniciar también a las personas y cerrar la cuenta
            </Text>
          </Pressable>
          <Text style={styles.hint}>
            Sin marcarla, las cuentas quedan en cero conservando establecimiento y
            personas.
          </Text>
          <View style={styles.buttonRow}>
            <Pressable style={styles.secondaryButton} onPress={() => setModal('email')}>
              <Text>Exportar por correo antes</Text>
            </Pressable>
            <Pressable style={styles.dangerButton} onPress={confirmReset}>
              <Text style={styles.dangerText}>Sí, resetear</Text>
            </Pressable>
            <Pressable style={styles.secondaryButton} onPress={() => setModal('none')}>
              <Text>Cancelar</Text>
            </Pressable>
          </View>
        </ScrollView>
      </Modal>

      <Modal
        visible={modal === 'editEstablishment' || modal === 'editPerson'}
        animationType="slide"
        onRequestClose={() => setModal('none')}
      >
        <View style={styles.content}>
          <Text style={styles.title}>
            {modal === 'editEstablishment' ? 'Editar establecimiento' : 'Cambiar nombre'}
          </Text>
          <TextInput
            style={styles.input}
            value={editText}
            onChangeText={setEditText}
            autoCapitalize="words"
            selectTextOnFocus
          />
          <View style={styles.buttonRow}>
            <Pressable
              style={styles.primaryButton}
              onPress={modal === 'editEstablishment' ? saveEstablishment : savePersonName}
            >
              <Text style={styles.primaryButtonText}>Guardar</Text>
            </Pressable>
            <Pressable style={styles.secondaryButton} onPress={() => setModal('none')}>
              <Text>Cancelar</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal
        visible={modal === 'editConsumption'}
        animationType="slide"
        onRequestClose={() => setModal('none')}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.title}>Editar consumo</Text>
          <Text style={styles.label}>Producto</Text>
          <ProductAutocomplete
            value={editProduct}
            onChangeText={setEditProduct}
            placeholder="Producto"
            selectTextOnFocus
            suggestions={searchCatalog(
              state.catalog,
              editProduct,
              account.establishment,
            )}
            onSelect={(suggestion) => {
              setEditProduct(suggestion.product.name);
              if (suggestion.price !== null) {
                setEditPrice(String(suggestion.price));
              }
            }}
          />
          <Text style={styles.label}>Precio por unidad</Text>
          <View style={styles.row}>
            <TextInput
              style={[styles.input, styles.flex]}
              value={editPrice}
              onChangeText={setEditPrice}
              keyboardType="decimal-pad"
              selectTextOnFocus
            />
            <Stepper value={editQuantity} onChange={setEditQuantity} />
          </View>
          <View style={styles.buttonRow}>
            <Pressable style={styles.primaryButton} onPress={saveConsumption}>
              <Text style={styles.primaryButtonText}>Guardar</Text>
            </Pressable>
            <Pressable style={styles.secondaryButton} onPress={() => setModal('none')}>
              <Text>Cancelar</Text>
            </Pressable>
          </View>
        </ScrollView>
      </Modal>

      {catalogModal}

      <StatusBar style="auto" />
    </View>
  );
}

function ProductAutocomplete({
  value,
  onChangeText,
  suggestions,
  onSelect,
  placeholder,
  selectTextOnFocus,
}: {
  value: string;
  onChangeText: (text: string) => void;
  suggestions: CatalogSuggestion[];
  onSelect: (suggestion: CatalogSuggestion) => void;
  placeholder?: string;
  selectTextOnFocus?: boolean;
}) {
  const [showSuggestions, setShowSuggestions] = useState(false);
  const visible = showSuggestions && value.trim().length > 0 && suggestions.length > 0;
  return (
    <View>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={(text) => {
          onChangeText(text);
          setShowSuggestions(true);
        }}
        onFocus={() => setShowSuggestions(true)}
        placeholder={placeholder}
        selectTextOnFocus={selectTextOnFocus}
        autoCapitalize="words"
      />
      {visible ? (
        <View style={styles.suggestionList}>
          {suggestions.map((suggestion) => (
            <Pressable
              key={suggestion.product.id}
              style={styles.suggestionRow}
              onPress={() => {
                setShowSuggestions(false);
                onSelect(suggestion);
              }}
              accessibilityRole="button"
            >
              <Text style={[styles.cardTitle, styles.flex]}>
                {suggestion.product.name}
              </Text>
              <Text style={styles.hint}>
                {suggestion.price !== null
                  ? `Precio sugerido: ${formatMoney(suggestion.price)}`
                  : 'Sin precio registrado'}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Stepper({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <View style={styles.stepper}>
      <Pressable
        style={styles.stepButton}
        onPress={() => onChange(Math.max(1, value - 1))}
        accessibilityLabel="Disminuir cantidad"
      >
        <Text style={styles.stepText}>−</Text>
      </Pressable>
      <Text style={styles.stepValue}>{value}</Text>
      <Pressable
        style={styles.stepButton}
        onPress={() => onChange(value + 1)}
        accessibilityLabel="Aumentar cantidad"
      >
        <Text style={styles.stepText}>+</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  center: {
    flex: 1,
    backgroundColor: '#fff',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  content: { padding: 20, paddingTop: 56, gap: 12 },
  title: { fontSize: 26, fontWeight: '700' },
  subtitle: { fontSize: 18, fontWeight: '600' },
  section: { fontSize: 18, fontWeight: '600', marginTop: 12 },
  label: { fontWeight: '600' },
  hint: { color: '#555' },
  notice: { color: '#157347', fontWeight: '600' },
  grandTotal: { fontSize: 20, fontWeight: '700' },
  input: {
    borderWidth: 1,
    borderColor: '#bbb',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  buttonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8 },
  primaryButton: {
    backgroundColor: '#1f6feb',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryButtonText: { color: '#fff', fontWeight: '700' },
  secondaryButton: {
    borderWidth: 1,
    borderColor: '#1f6feb',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  dangerButton: {
    borderWidth: 1,
    borderColor: '#c0392b',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  dangerText: { color: '#c0392b', fontWeight: '600' },
  link: { color: '#1f6feb', fontWeight: '600', paddingVertical: 4 },
  card: { borderWidth: 1, borderColor: '#ddd', borderRadius: 10, padding: 14, gap: 8 },
  cardTitle: { fontSize: 16, fontWeight: '700' },
  barTrack: { height: 8, backgroundColor: '#eee', borderRadius: 4, overflow: 'hidden' },
  barFill: { height: 8, backgroundColor: '#1f6feb' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: '#1f6feb',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { fontSize: 20, fontWeight: '700', color: '#1f6feb' },
  stepValue: { fontSize: 16, fontWeight: '700', minWidth: 24, textAlign: 'center' },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 24,
  },
  popupCard: { backgroundColor: '#fff', borderRadius: 14, padding: 20, gap: 12 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  chip: {
    borderWidth: 1,
    borderColor: '#1f6feb',
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  chipSelected: { backgroundColor: '#1f6feb' },
  chipText: { color: '#1f6feb', fontWeight: '700', fontSize: 16 },
  chipTextSelected: { color: '#fff' },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  checkbox: { fontSize: 22 },
  suggestionList: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    marginTop: 6,
    overflow: 'hidden',
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#eee',
    backgroundColor: '#f7f9fc',
  },
});
