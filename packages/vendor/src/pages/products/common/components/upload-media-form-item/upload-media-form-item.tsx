import { createContext, useContext, useEffect, useRef, useState } from 'react';

import { UseFormReturn } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import config from 'virtual:mercur/config';

import { FileType, FileUpload } from "@components/common/file-upload"
import { Form } from "@components/common/form"
import { formatFileSize } from '../../../../../lib/format-file-size';
import { EditStoreSchema } from '../../../../store/store-edit/components/edit-store-form/edit-store-form';
import { MediaSchema } from '../../../create/constants'
import { EditProductMediaSchemaType, ProductCreateSchemaType } from '../../../create/types'

type Media = z.infer<typeof MediaSchema>;
type UploadError = { id: string; message: string };

const SUPPORTED_FORMATS = Object.keys(config.imageFormats);

const SUPPORTED_FORMATS_FILE_EXTENSIONS = Object.values(config.imageFormats).flat();

export const ProductMediaValidationContext = createContext<((checking: boolean) => void) | null>(null);

export const UploadMediaFormItem = ({
  form,
  append,
  showHint = true
}: {
  form:
    | UseFormReturn<ProductCreateSchemaType>
    | UseFormReturn<EditProductMediaSchemaType>
    | UseFormReturn<z.infer<typeof EditStoreSchema>>;
  append: (value: Media[]) => void;
  showHint?: boolean;
}) => {
  const { t } = useTranslation();
  const onValidationChange = useContext(ProductMediaValidationContext);
  const [isChecking, setIsChecking] = useState(false);
  const checking = useRef(false);
  const mounted = useRef(true);
  const [imageErrors, setImageErrors] = useState<UploadError[]>([]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const getFormatError = ({ file }: FileType) =>
    SUPPORTED_FORMATS.includes(file.type) ? undefined :
      t('products.media.invalidFileType', {
        name: file.name,
        types: SUPPORTED_FORMATS_FILE_EXTENSIONS.join(', '),
      });

  const getSizeError = ({ file }: FileType) =>
    file.size <= config.imageLimit ? undefined :
      t('products.media.fileTooLarge', {
        name: file.name,
        size: formatFileSize(config.imageLimit),
      });

  const onUploaded = async (files: FileType[]) => {
    if (checking.current || !files.length) {
      files.forEach(file => URL.revokeObjectURL(file.url));
      return;
    }

    form.clearErrors('media');
    setImageErrors([]);
    const aspectRatio = config.productImageAspectRatio;
    if (!aspectRatio) {
      const error = files.map(getFormatError).find(Boolean) ??
        files.map(getSizeError).find(Boolean);
      if (error) {
        form.setError('media', { type: 'invalid_file', message: error });
        files.forEach(file => URL.revokeObjectURL(file.url));
      } else {
        append(files.map(file => ({ ...file, isThumbnail: false })));
      }
      return;
    }

    checking.current = true;
    setIsChecking(true);
    onValidationChange?.(true);
    const accepted: Media[] = [];
    const errors: UploadError[] = [];
    try {
      for (const file of files) {
        if (!mounted.current) break;

        const basicError = getFormatError(file) ?? getSizeError(file);
        if (basicError) {
          errors.push({ id: file.id, message: basicError });
          URL.revokeObjectURL(file.url);
          continue;
        }
        const name = file.file.name;
        let image: ImageBitmap;
        try {
          image = await createImageBitmap(file.file);
        } catch {
          errors.push({
            id: file.id,
            message: t('products.media.unreadableImage', {
              name,
            }),
          });
          URL.revokeObjectURL(file.url);
          continue;
        }

        const matchesRatio =
          BigInt(image.width) * BigInt(aspectRatio.height) ===
          BigInt(image.height) * BigInt(aspectRatio.width);
        image.close();
        if (matchesRatio) {
          accepted.push({ ...file, isThumbnail: false });
        } else {
          errors.push({
            id: file.id,
            message: t('products.media.invalidAspectRatio', {
              name,
              width: aspectRatio.width,
              height: aspectRatio.height,
            }),
          });
          URL.revokeObjectURL(file.url);
        }
      }

      if (!mounted.current) {
        files.forEach(file => URL.revokeObjectURL(file.url));
        return;
      }
      if (accepted.length) {
        append(accepted);
      }
      setImageErrors(errors);
    } finally {
      checking.current = false;
      if (mounted.current) setIsChecking(false);
      onValidationChange?.(false);
    }
  };

  return (
    <Form.Field
      control={form.control as UseFormReturn<EditProductMediaSchemaType>['control']}
      name="media"
      render={() => {
        return (
          <Form.Item>
            <div className="flex flex-col gap-y-2">
              <div className="flex flex-col gap-y-1">
                <Form.Label optional>{t('products.media.label')}</Form.Label>
                {showHint && <Form.Hint>{t('products.media.editHint')}</Form.Hint>}
              </div>
              <Form.Control>
                <FileUpload
                  label={t('products.media.uploadImagesLabel')}
                  hint={t('products.media.uploadImagesHint')}
                  hasError={!!form.formState.errors.media || imageErrors.length > 0}
                  disabled={isChecking}
                  formats={SUPPORTED_FORMATS}
                  onUploaded={onUploaded}
                />
              </Form.Control>
              <Form.ErrorMessage />
              {imageErrors.length > 0 && (
                <ul role="alert" className="text-ui-fg-error break-words txt-compact-small">
                  {imageErrors.map(({ id, message }) => <li key={id}>{message}</li>)}
                </ul>
              )}
            </div>
          </Form.Item>
        );
      }}
    />
  );
};
