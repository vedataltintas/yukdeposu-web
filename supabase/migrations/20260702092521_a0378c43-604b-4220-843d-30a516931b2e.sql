
CREATE TABLE public.contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL UNIQUE REFERENCES public.load_requests(id) ON DELETE CASCADE,
  offer_id uuid NOT NULL REFERENCES public.offers(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL,
  carrier_id uuid NOT NULL,
  price numeric NOT NULL,
  content text NOT NULL,
  customer_approved_at timestamptz,
  carrier_approved_at timestamptz,
  fully_signed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON public.contracts TO authenticated;
GRANT ALL ON public.contracts TO service_role;

ALTER TABLE public.contracts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Parties can view their contracts"
ON public.contracts FOR SELECT TO authenticated
USING (auth.uid() = customer_id OR auth.uid() = carrier_id OR public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can insert contracts"
ON public.contracts FOR INSERT TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Approval-only update policy: parties can only touch their own approval column
CREATE POLICY "Customer can approve own contract"
ON public.contracts FOR UPDATE TO authenticated
USING (auth.uid() = customer_id)
WITH CHECK (auth.uid() = customer_id);

CREATE POLICY "Carrier can approve own contract"
ON public.contracts FOR UPDATE TO authenticated
USING (auth.uid() = carrier_id)
WITH CHECK (auth.uid() = carrier_id);

CREATE POLICY "Admins can update contracts"
ON public.contracts FOR UPDATE TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE INDEX idx_contracts_customer ON public.contracts(customer_id);
CREATE INDEX idx_contracts_carrier ON public.contracts(carrier_id);

CREATE TRIGGER update_contracts_updated_at
BEFORE UPDATE ON public.contracts
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Guard trigger: parties can only set their own approval timestamp, nothing else
CREATE OR REPLACE FUNCTION public.guard_contract_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.has_role(auth.uid(), 'admin') THEN
    RETURN NEW;
  END IF;

  IF auth.uid() = OLD.customer_id THEN
    IF NEW.request_id IS DISTINCT FROM OLD.request_id
      OR NEW.offer_id IS DISTINCT FROM OLD.offer_id
      OR NEW.customer_id IS DISTINCT FROM OLD.customer_id
      OR NEW.carrier_id IS DISTINCT FROM OLD.carrier_id
      OR NEW.price IS DISTINCT FROM OLD.price
      OR NEW.content IS DISTINCT FROM OLD.content
      OR NEW.carrier_approved_at IS DISTINCT FROM OLD.carrier_approved_at THEN
      RAISE EXCEPTION 'Sadece kendi onayınızı verebilirsiniz';
    END IF;
    IF OLD.customer_approved_at IS NOT NULL THEN
      NEW.customer_approved_at := OLD.customer_approved_at;
    END IF;
  ELSIF auth.uid() = OLD.carrier_id THEN
    IF NEW.request_id IS DISTINCT FROM OLD.request_id
      OR NEW.offer_id IS DISTINCT FROM OLD.offer_id
      OR NEW.customer_id IS DISTINCT FROM OLD.customer_id
      OR NEW.carrier_id IS DISTINCT FROM OLD.carrier_id
      OR NEW.price IS DISTINCT FROM OLD.price
      OR NEW.content IS DISTINCT FROM OLD.content
      OR NEW.customer_approved_at IS DISTINCT FROM OLD.customer_approved_at THEN
      RAISE EXCEPTION 'Sadece kendi onayınızı verebilirsiniz';
    END IF;
    IF OLD.carrier_approved_at IS NOT NULL THEN
      NEW.carrier_approved_at := OLD.carrier_approved_at;
    END IF;
  END IF;

  IF NEW.customer_approved_at IS NOT NULL AND NEW.carrier_approved_at IS NOT NULL AND NEW.fully_signed_at IS NULL THEN
    NEW.fully_signed_at := now();
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER guard_contract_update_trg
BEFORE UPDATE ON public.contracts
FOR EACH ROW EXECUTE FUNCTION public.guard_contract_update();

-- Extend accept-offer trigger to create a contract automatically
CREATE OR REPLACE FUNCTION public.handle_offer_accepted()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _lr public.load_requests%ROWTYPE;
  _carrier_name text;
  _customer_name text;
  _content text;
BEGIN
  IF NEW.status = 'accepted' AND (OLD.status IS DISTINCT FROM 'accepted') THEN
    UPDATE public.load_requests
       SET assigned_carrier_id = NEW.carrier_id,
           status = 'assigned'
     WHERE id = NEW.request_id
     RETURNING * INTO _lr;

    UPDATE public.offers
       SET status = 'rejected'
     WHERE request_id = NEW.request_id
       AND id <> NEW.id
       AND status = 'pending';

    SELECT COALESCE(full_name,'Taşıyıcı') INTO _carrier_name FROM public.profiles WHERE id = NEW.carrier_id;
    SELECT COALESCE(full_name,'Müşteri') INTO _customer_name FROM public.profiles WHERE id = _lr.customer_id;

    _content :=
      'TAŞIMA HİZMETİ SÖZLEŞMESİ' || E'\n\n' ||
      'İşbu sözleşme, aşağıda kimlik bilgileri yer alan Müşteri ile Taşıyıcı arasında, ulax platformu üzerinden ' ||
      to_char(now(),'DD.MM.YYYY') || ' tarihinde akdedilmiştir.' || E'\n\n' ||
      '1. TARAFLAR' || E'\n' ||
      '   Müşteri : ' || _customer_name || E'\n' ||
      '   Taşıyıcı: ' || _carrier_name || E'\n\n' ||
      '2. TAŞIMA KONUSU' || E'\n' ||
      '   İlan Başlığı  : ' || COALESCE(_lr.title,'-') || E'\n' ||
      '   Araç Tipi     : ' || COALESCE(_lr.vehicle_type,'-') || E'\n' ||
      '   Ağırlık (kg)  : ' || COALESCE(_lr.weight_kg::text,'-') || E'\n' ||
      '   Yükleme Adresi: ' || COALESCE(_lr.pickup_address,'-') || E'\n' ||
      '   Teslim Adresi : ' || COALESCE(_lr.delivery_address,'-') || E'\n\n' ||
      '3. BEDEL VE ÖDEME' || E'\n' ||
      '   Kabul edilen taşıma bedeli: ' || NEW.price::text || ' TL' || E'\n' ||
      '   Ödeme, teslimat sonrası platform üzerinden gerçekleştirilecektir.' || E'\n\n' ||
      '4. TARAFLARIN YÜKÜMLÜLÜKLERİ' || E'\n' ||
      '   a) Taşıyıcı, yükü belirtilen adresten teslim alarak sağlam biçimde teslim adresine ulaştırmayı taahhüt eder.' || E'\n' ||
      '   b) Müşteri, yükleme sırasında yükün doğru bilgilerle hazır olmasını sağlar.' || E'\n' ||
      '   c) Taraflar, taşıma sürecinde platform üzerinden iletişim kurmayı kabul eder.' || E'\n\n' ||
      '5. SORUMLULUK' || E'\n' ||
      '   Taşıma sırasında oluşabilecek hasar ve kayıplarda 4925 sayılı Karayolu Taşıma Kanunu ve ilgili mevzuat uygulanır.' || E'\n\n' ||
      '6. ANLAŞMAZLIK' || E'\n' ||
      '   Taraflar, uyuşmazlıkların çözümünde öncelikle ulax destek birimine başvurmayı kabul eder.' || E'\n\n' ||
      '7. YÜRÜRLÜK' || E'\n' ||
      '   Bu sözleşme, her iki tarafın elektronik ortamda onaylaması ile yürürlüğe girer.' || E'\n';

    INSERT INTO public.contracts (request_id, offer_id, customer_id, carrier_id, price, content)
    VALUES (NEW.request_id, NEW.id, _lr.customer_id, NEW.carrier_id, NEW.price, _content)
    ON CONFLICT (request_id) DO UPDATE SET
      offer_id = EXCLUDED.offer_id,
      price = EXCLUDED.price,
      content = EXCLUDED.content,
      customer_approved_at = NULL,
      carrier_approved_at = NULL,
      fully_signed_at = NULL,
      updated_at = now();

    INSERT INTO public.notifications (user_id, type, title, body, link)
    VALUES
      (_lr.customer_id, 'contract_ready', 'Sözleşme hazır', 'Kabul ettiğiniz teklif için sözleşme oluşturuldu. Lütfen inceleyip onaylayın.', '/sozlesmeler/' || NEW.request_id::text),
      (NEW.carrier_id, 'contract_ready', 'Sözleşme hazır', 'Teklifiniz kabul edildi. Sözleşmeyi inceleyip onaylayın.', '/sozlesmeler/' || NEW.request_id::text);
  END IF;
  RETURN NEW;
END;
$$;
