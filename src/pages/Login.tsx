import { useState } from 'react';
import { AxiosError } from 'axios';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useAuth, loginUser } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useNavigate } from 'react-router-dom';

const formSchema = z.object({
  email: z.string().email({
    message: "Por favor ingrese un email válido.",
  }),
  password: z.string().min(6, {
    message: "La contraseña debe tener al menos 6 caracteres.",
  }),
});

export default function Login() {
  const [error, setError] = useState<string | null>(null);
  const { login } = useAuth();
  const navigate = useNavigate();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  async function onSubmit(values: z.infer<typeof formSchema>) {
    try {
      const data = await loginUser(values);
      if (data.user?.role !== 'ADMIN') {
        setError('Esta cuenta no tiene acceso al panel de administración.');
        return;
      }
      login(data.access_token, data.user);
      navigate('/');
    } catch (err: unknown) {
      const data = err instanceof AxiosError ? (err.response?.data as { message?: string } | undefined) : undefined;
      setError(data?.message || 'Error al iniciar sesión');
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-frame p-4">
      <img src="/isologo.png" alt="Nimvu" className="h-12 w-12" />
      <Card className="w-full max-w-[380px]">
        <CardHeader>
          <CardTitle className="text-center text-3xl">Iniciar Sesión</CardTitle>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Email</FormLabel>
                    <FormControl>
                      <Input placeholder="admin@nimvu.com" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Contraseña</FormLabel>
                    <FormControl>
                      <Input type="password" placeholder="******" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              {error && <div className="text-sm text-destructive">{error}</div>}
              <Button type="submit" className="w-full">Ingresar</Button>
            </form>
          </Form>
        </CardContent>
      </Card>
    </div>
  );
}
